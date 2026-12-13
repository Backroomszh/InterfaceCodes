import assert from 'node:assert/strict';
import { test } from 'vitest';
import { parseManifest, syncDeployment } from '../../scripts/deploy/sync';
import { hashContent } from '../../scripts/deploy/utils';

const definition = 'MediaWiki:Gadgets-definition';
const dropped = 'MediaWiki:Gadget-Old.js';
const next = 'MediaWiki:Gadget-New.js';
const currentDefinition = '== General ==\n* New[ResourceLoader]|New.js';
const entry = (content: string) => ({
    hash: hashContent(content),
    content,
    sourcePaths: ['src/test'],
});
const artifacts = { [definition]: entry(currentDefinition), [next]: entry('new asset') };
const previous = {
    [definition]: hashContent('old definition'),
    [dropped]: hashContent('old asset'),
};

const setup = (pages: Record<string, string> = { [dropped]: 'old asset' }) => {
    const calls: Array<string> = [];
    let savedManifest: Record<string, string> | undefined;
    const target: Parameters<typeof syncDeployment>[2] = {
        read(title) {
            calls.push(`read ${title}`);
            return Promise.resolve(pages[title] ?? null);
        },
        save(title, content) {
            calls.push(`save ${title}`);
            pages[title] = content;
            return Promise.resolve();
        },
        remove(title) {
            calls.push(`delete ${title}`);
            return Promise.resolve();
        },
        saveManifest(manifest) {
            calls.push('manifest');
            savedManifest = manifest;
            return Promise.resolve();
        },
    };
    return { calls, target, manifest: () => savedManifest };
};

test('definition is published after assets and before deletion, and the manifest is last', async () => {
    const { calls, target, manifest } = setup();
    assert.equal(await syncDeployment(previous, artifacts, target), true);
    assert.deepEqual(calls, [
        `read ${dropped}`,
        `save ${next}`,
        `save ${definition}`,
        `read ${definition}`,
        `read ${dropped}`,
        `delete ${dropped}`,
        'manifest',
    ]);
    assert.deepEqual(manifest(), {
        [next]: artifacts[next].hash,
        [definition]: artifacts[definition].hash,
    });
});

test('removes a retired stylesheet even when no remaining page needs an edit', async () => {
    const css = 'MediaWiki:Gadget-Old.css';
    const { calls, target } = setup({ [definition]: currentDefinition, [css]: 'old css' });
    await syncDeployment(
        {
            [definition]: artifacts[definition].hash,
            [next]: artifacts[next].hash,
            [css]: hashContent('old css'),
        },
        artifacts,
        target,
    );
    assert.deepEqual(calls, [
        `read ${css}`,
        `read ${definition}`,
        `read ${css}`,
        `delete ${css}`,
        'manifest',
    ]);
});

test('already-missing pages do not block a retry', async () => {
    const { calls, target } = setup({});
    await syncDeployment(previous, artifacts, target);
    assert.ok(!calls.includes(`delete ${dropped}`));
    assert.equal(calls.at(-1), 'manifest');
});

test('does not delete manually changed content or commit new hashes', async () => {
    const { calls, target } = setup({ [dropped]: 'manual edit' });
    await assert.rejects(syncDeployment(previous, artifacts, target), /wiki content differs/);
    assert.deepEqual(calls, [`read ${dropped}`]);
});

test('checks again if a page is changed after the preflight', async () => {
    const pages = { [dropped]: 'old asset' };
    const { calls, target } = setup(pages);
    const save = target.save;
    target.save = async (title, content, sourcePaths) => {
        pages[dropped] = 'changed after preflight';
        await save(title, content, sourcePaths);
    };
    await assert.rejects(syncDeployment(previous, artifacts, target), /wiki content differs/);
    assert.equal(calls.filter(call => call === `read ${dropped}`).length, 2);
    assert.ok(!calls.includes(`delete ${dropped}`));
    assert.ok(!calls.includes('manifest'));
});

test('does not delete if live gadget definitions differ from the build', async () => {
    const { calls, target } = setup({ [definition]: 'live definition', [dropped]: 'old asset' });
    await assert.rejects(
        syncDeployment(
            { ...previous, [definition]: artifacts[definition].hash },
            artifacts,
            target,
        ),
        /Live Gadgets-definition differs/,
    );
    assert.equal(calls.filter(call => call === `read ${dropped}`).length, 1);
    assert.ok(!calls.includes('manifest'));
});

test('blocks deletion before writing if the build still references the retired asset', async () => {
    const { calls, target } = setup();
    await assert.rejects(
        syncDeployment(
            previous,
            {
                ...artifacts,
                [definition]: entry(`${currentDefinition}|Old.js`),
            },
            target,
        ),
        /still references/,
    );
    assert.deepEqual(calls, []);
});

test('never deletes an untracked gadget, a global asset, metadata, or a similarly named non-gadget', async () => {
    const { calls, target } = setup({ [dropped]: 'untracked gadget' });
    const old = {
        [definition]: previous[definition],
        'MediaWiki:Common.js': hashContent('old global'),
        'MediaWiki:Deployment.json': hashContent('metadata'),
        'MediaWiki:Gadget-summary.json': hashContent('JSON'),
        'MediaWiki:Gadget-X.css/subpage.js': hashContent('subpage'),
    };
    await syncDeployment(old, artifacts, target);
    assert.deepEqual(calls, [`save ${next}`, `save ${definition}`, 'manifest']);
});

test('a failed save stops before deletion and a failed deletion keeps old hashes for retry', async () => {
    const failedSave = setup();
    failedSave.target.save = () => Promise.reject(new Error('edit failed'));
    await assert.rejects(syncDeployment(previous, artifacts, failedSave.target), /edit failed/);
    assert.deepEqual(failedSave.calls, [`read ${dropped}`]);

    const failedDelete = setup();
    failedDelete.target.remove = () => Promise.reject(new Error('delete failed'));
    await assert.rejects(syncDeployment(previous, artifacts, failedDelete.target), /delete failed/);
    assert.ok(!failedDelete.calls.includes('manifest'));
});

test('assets with equivalent MediaWiki titles are not treated as retired', async () => {
    const { calls, target } = setup();
    await syncDeployment(
        {
            [definition]: previous[definition],
            'MediaWiki:Gadget-New_Editor.js': hashContent('old'),
        },
        {
            [definition]: artifacts[definition],
            'MediaWiki:Gadget-New Editor.js': entry('new'),
        },
        target,
    );
    assert.ok(calls.every(call => !call.startsWith('delete')));
});

test('an unchanged deployment does not read, save or remove pages', async () => {
    const { calls, target } = setup();
    assert.equal(
        await syncDeployment(
            { [definition]: artifacts[definition].hash, [next]: artifacts[next].hash },
            artifacts,
            target,
        ),
        false,
    );
    assert.deepEqual(calls, []);
});

test('malformed deployment metadata and incomplete build output cannot trigger deletes', async () => {
    assert.deepEqual(parseManifest(null), {});
    assert.deepEqual(parseManifest(JSON.stringify(previous)), previous);
    for (const bad of ['', '[]', 'null', '{"MediaWiki:Gadget-Old.js":"bad hash"}']) {
        assert.throws(() => parseManifest(bad));
    }
    const { calls, target } = setup();
    await assert.rejects(
        syncDeployment(previous, { [next]: artifacts[next] }, target),
        /Missing or empty/,
    );
    assert.deepEqual(calls, []);
});
