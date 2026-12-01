/**
 * 把工作区里的自动修复结果聚合为一个提交推送到 main，然后触发 CI 工作流。
 *
 * 由 .github/workflows/auto-fix.yaml 在 oxlint --fix 与 oxfmt 之后调用。
 * 本地可用 `pnpm exec tsx scripts/ci/auto-fix.ts --dry-run` 查看将被提交的文件。
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { Octokit } from '@octokit/rest';

interface ChangedFile {
    path: string;
    mode: GitMode;
}

interface BlobEntry {
    path: string;
    mode: GitMode;
    type: 'blob';
    sha: string;
}

type GitMode = '100644' | '100755';

const COMMIT_MESSAGE = 'chore(auto): apply lint and formatting fixes [skip ci]';
const CI_WORKFLOW = 'ci.yaml';

const isConflict = (error: unknown): boolean =>
    error instanceof Error && (error as { status?: number }).status === 422;

const getEnv = (name: string): string => {
    const value = process.env[name];
    if (!value) {
        throw new Error(`缺少环境变量 ${name}`);
    }
    return value;
};

const runGit = (args: Array<string>): string => execFileSync('git', args, { encoding: 'utf8' });

/** 读取已跟踪文件的改动；未跟踪文件忽略，删除/重命名/复制直接报错。 */
const listChangedFiles = (): Array<string> => {
    const output = execFileSync('git', ['status', '--porcelain=v1', '-z'], {
        encoding: 'utf8',
    });
    const entries = output.split('\0').filter(entry => entry.length > 0);
    const paths: Array<string> = [];

    for (const entry of entries) {
        const status = entry.slice(0, 2);
        const path = entry.slice(3);

        if (status.includes('D') || status.includes('R') || status.includes('C')) {
            throw new Error(`自动修复不应产生删除、重命名或复制：${path}`);
        }
        if (status === '??') {
            continue;
        }
        paths.push(path);
    }

    return paths;
};

const resolveMode = (path: string): GitMode => {
    const output = runGit(['ls-files', '-s', '--', path]);
    const mode = output.split(' ')[0];

    if (mode === '100644' || mode === '100755') {
        return mode;
    }
    throw new Error(`不支持的文件模式 ${String(mode)}：${path}`);
};

const resolveChangedFiles = (): Array<ChangedFile> =>
    listChangedFiles().map(path => ({ path, mode: resolveMode(path) }));

const createBlobs = async (
    octokit: Octokit,
    owner: string,
    repo: string,
    files: Array<ChangedFile>,
): Promise<Array<BlobEntry>> => {
    const blobs: Array<BlobEntry> = [];

    for (const file of files) {
        const { data } = await octokit.rest.git.createBlob({
            owner,
            repo,
            content: readFileSync(file.path).toString('base64'),
            encoding: 'base64',
        });
        blobs.push({ path: file.path, mode: file.mode, type: 'blob', sha: data.sha });
    }

    return blobs;
};

const createCommit = async (
    octokit: Octokit,
    owner: string,
    repo: string,
    ref: string,
    blobs: Array<BlobEntry>,
): Promise<string> => {
    const maxAttempts = 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const { data: branch } = await octokit.rest.repos.getBranch({
            owner,
            repo,
            branch: ref,
        });
        const { data: tree } = await octokit.rest.git.createTree({
            owner,
            repo,
            base_tree: branch.commit.commit.tree.sha,
            tree: blobs,
        });
        // 不传 author/committer，GitHub 会使用 token 对应的账号（Actions 下是 github-actions[bot]）。
        const { data: commit } = await octokit.rest.git.createCommit({
            owner,
            repo,
            message: COMMIT_MESSAGE,
            tree: tree.sha,
            parents: [branch.commit.sha],
        });

        try {
            await octokit.rest.git.updateRef({
                owner,
                repo,
                ref: `heads/${ref}`,
                sha: commit.sha,
                force: false,
            });
            return commit.sha;
        } catch (error) {
            if (!isConflict(error) || attempt === maxAttempts) {
                throw error;
            }
            console.warn(`更新 ${ref} 时发生冲突，重新基于最新提交重试`);
        }
    }

    throw new Error('重试次数耗尽，未能创建提交');
};

const main = async (): Promise<void> => {
    const dryRun = process.argv.includes('--dry-run');
    const files = resolveChangedFiles();

    if (files.length === 0) {
        console.log('没有需要提交的自动修复改动');
    } else {
        for (const file of files) {
            console.log(`待提交：${file.path}`);
        }
    }

    if (dryRun) {
        console.log('dry-run：跳过提交与 CI 触发');
        return;
    }

    const repository = getEnv('GITHUB_REPOSITORY');
    const [owner, repo] = repository.split('/');
    if (!owner || !repo) {
        throw new Error(`无法解析 GITHUB_REPOSITORY：${repository}`);
    }

    const ref = process.env['GITHUB_REF_NAME'] ?? 'main';
    const octokit = new Octokit({ auth: getEnv('GITHUB_TOKEN') });

    if (files.length > 0) {
        const blobs = await createBlobs(octokit, owner, repo, files);
        const sha = await createCommit(octokit, owner, repo, ref, blobs);
        console.log(`已提交 ${files.length} 个文件：${sha}`);
    }

    await octokit.rest.actions.createWorkflowDispatch({
        owner,
        repo,
        workflow_id: CI_WORKFLOW,
        ref,
    });
    console.log(`已触发 ${CI_WORKFLOW}（ref=${ref}）`);
};

try {
    await main();
} catch (error) {
    console.error(error);
    process.exitCode = 1;
}
