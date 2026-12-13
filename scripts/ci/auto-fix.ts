/** Publish the formatting changes from the checked-out commit, then select the exact deploy SHA. */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { simpleGit } from 'simple-git';
import { prepareDeployment } from './publish';

const mainRef = 'refs/heads/main';
const git = simpleGit({
    config: [
        'user.name=github-actions[bot]',
        'user.email=41898282+github-actions[bot]@users.noreply.github.com',
    ],
});

const listChangedFiles = async () => {
    const { files } = await git.status(['--untracked-files=no']);
    return files.map(({ path, index, working_dir: workingTree }) => {
        if (index !== ' ' || workingTree !== 'M') {
            throw new Error(`Unexpected staged or non-modification change: ${path}`);
        }
        return path;
    });
};

const readRemoteHead = async () => {
    const sha = (await git.listRemote(['--exit-code', 'origin', mainRef])).split('\t')[0];
    if (!sha || !/^[a-f0-9]{40}$/.test(sha)) {
        throw new Error('Could not determine the current main commit');
    }
    return sha;
};

const run = async () => {
    const files = await listChangedFiles();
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
    const base = (await git.revparse(['HEAD'])).trim();
    const deploySha = await prepareDeployment(base, files.length > 0, {
        readRemoteHead,
        async commit() {
            await git.add(['--', ...files]);
            await git.commit('chore(auto): apply lint and formatting fixes', {
                '--no-gpg-sign': null,
            });
            return (await git.revparse(['HEAD'])).trim();
        },
        push(commit) {
            // Scope the credential to this command; do not persist it in the checkout.
            execFileSync('git', ['push', 'origin', `${commit}:${mainRef}`], {
                env: {
                    ...process.env,
                    GIT_CONFIG_COUNT: '1',
                    GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
                    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`,
                },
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
    await run();
} catch (error) {
    console.error(error);
    process.exitCode = 1;
}
