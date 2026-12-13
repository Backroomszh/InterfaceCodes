/** Publish the formatting changes from the checked-out commit, then select the exact deploy SHA. */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { prepareDeployment } from './publish';

const mainRef = 'refs/heads/main';
const git = (args: Array<string>, env: NodeJS.ProcessEnv = process.env) =>
    execFileSync('git', args, { encoding: 'utf8', env });

const listChangedFiles = () =>
    git(['status', '--porcelain=v1', '-z', '--untracked-files=no'])
        .split('\0')
        .filter(Boolean)
        .map(entry => {
            if (entry.slice(0, 3) !== ' M ') {
                throw new Error(`Unexpected staged or non-modification change: ${entry}`);
            }
            return entry.slice(3);
        });

const readRemoteHead = () => {
    const sha = git(['ls-remote', '--exit-code', 'origin', mainRef]).split('\t')[0];
    if (!sha || !/^[a-f0-9]{40}$/.test(sha)) {
        throw new Error('Could not determine the current main commit');
    }
    return sha;
};

const run = () => {
    const files = listChangedFiles();
    for (const file of files) {
        console.log(`Formatted: ${file}`);
    }
    if (process.argv.includes('--dry-run')) {
        return;
    }
    const outputFile = process.env['GITHUB_OUTPUT'];
    const token = process.env['GITHUB_TOKEN'];
    if (!outputFile || !token || process.env['GITHUB_REF'] !== mainRef) {
        throw new Error(
            'Publishing formatting changes is only supported by the main deployment workflow',
        );
    }
    const base = git(['rev-parse', 'HEAD']).trim();
    const deploySha = prepareDeployment(base, files.length > 0, {
        readRemoteHead,
        commit() {
            git(['add', '--', ...files]);
            git([
                '-c',
                'user.name=github-actions[bot]',
                '-c',
                'user.email=41898282+github-actions[bot]@users.noreply.github.com',
                '-c',
                'commit.gpgsign=false',
                'commit',
                '-m',
                'chore(auto): apply lint and formatting fixes',
            ]);
            return git(['rev-parse', 'HEAD']).trim();
        },
        push(commit) {
            // Scope the credential to this command; do not persist it in the checkout.
            git(['push', 'origin', `${commit}:${mainRef}`], {
                ...process.env,
                GIT_CONFIG_COUNT: '1',
                GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
                GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`,
            });
        },
    });
    if (deploySha === null) {
        console.log(
            'main advanced during validation; skip this run rather than replaying stale formatting.',
        );
        return;
    }
    appendFileSync(outputFile, `deploy_sha=${deploySha}\n`);
    console.log(`Selected validated deployment commit: ${deploySha}`);
};

try {
    run();
} catch (error) {
    console.error(error);
    process.exitCode = 1;
}
