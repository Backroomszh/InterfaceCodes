import type { contentHashObj } from '@/types/deploy';
import { hashContent, needDeploy } from './utils';

const definitionTitle = 'MediaWiki:Gadgets-definition';
const managedGadget = /^MediaWiki:Gadget-[\p{L}\p{M}\p{N}_. -]+\.(?:js|css)$/u;
const normalizeTitle = (title: string) => title.replace(/[_ ]+/g, ' ');

type DeploymentManifest = Record<string, string>;

interface DeploymentTarget {
    read: (title: string) => Promise<string | null>;
    save: (title: string, content: string, sourcePaths: Array<string>) => Promise<void>;
    remove: (title: string) => Promise<void>;
    saveManifest: (manifest: DeploymentManifest, sourcePaths: Array<string>) => Promise<void>;
}

const parseManifest = (content: string | null): DeploymentManifest => {
    if (content === null) {
        return {};
    }
    const value: unknown = JSON.parse(content);
    if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value) ||
        Object.entries(value).some(
            ([title, hash]) =>
                !title.startsWith('MediaWiki:') ||
                typeof hash !== 'string' ||
                !/^[a-f0-9]{64}$/.test(hash),
        )
    ) {
        throw new Error('Invalid deployment manifest; refusing to sync wiki pages.');
    }
    return value as DeploymentManifest;
};

const syncDeployment = async (
    previous: DeploymentManifest,
    artifacts: contentHashObj,
    target: DeploymentTarget,
): Promise<boolean> => {
    const definition = artifacts[definitionTitle];
    if (!definition?.content.trim()) {
        throw new Error(
            'Missing or empty Gadgets-definition artifact; refusing to sync wiki pages.',
        );
    }

    const current = Object.fromEntries(
        Object.entries(artifacts).map(([title, { hash }]) => [title, hash]),
    );
    const currentTitles = new Set(Object.keys(current).map(normalizeTitle));
    const referenced = new Set(
        definition.content.split('\n').flatMap(line => {
            const files = /^\* .*?\]\|(.+)$/.exec(line)?.[1];
            return (
                files?.split('|').map(file => normalizeTitle(`MediaWiki:Gadget-${file.trim()}`)) ??
                []
            );
        }),
    );
    const retired = Object.entries(previous).filter(
        ([title]) => managedGadget.test(title) && !currentTitles.has(normalizeTitle(title)),
    );
    if (
        Object.keys(previous).length === Object.keys(current).length &&
        Object.entries(current).every(([title, hash]) => previous[title] === hash)
    ) {
        return false;
    }

    for (const [title] of retired) {
        if (referenced.has(normalizeTitle(title))) {
            throw new Error(`Cannot retire ${title}: Gadgets-definition still references it.`);
        }
    }

    const verifyRetiredAsset = async (title: string, deployedHash: string) => {
        const content = await target.read(title);
        if (content !== null && hashContent(content) !== deployedHash) {
            throw new Error(
                `Will not delete ${title}: wiki content differs from the last deployment.`,
            );
        }
        return content !== null;
    };

    // Report conflicts before publishing anything. Recheck each page immediately before deletion.
    for (const [title, deployedHash] of retired) {
        await verifyRetiredAsset(title, deployedHash);
    }

    // Publish new assets before registering them, then unregister old assets before deleting them.
    const updates = needDeploy(previous, artifacts);
    const { [definitionTitle]: definitionUpdate, ...pageUpdates } = updates;
    for (const [title, { content, sourcePaths }] of Object.entries(pageUpdates)) {
        await target.save(title, content, sourcePaths);
    }
    if (definitionUpdate) {
        await target.save(definitionTitle, definitionUpdate.content, definitionUpdate.sourcePaths);
    }

    if (retired.length) {
        const liveDefinition = await target.read(definitionTitle);
        if (liveDefinition === null || hashContent(liveDefinition) !== definition.hash) {
            throw new Error(
                'Live Gadgets-definition differs from the build; refusing to delete gadget assets.',
            );
        }
    }
    for (const [title, deployedHash] of retired) {
        if (await verifyRetiredAsset(title, deployedHash)) {
            await target.remove(title);
        }
    }

    const sourcePaths = [...new Set(Object.values(updates).flatMap(entry => entry.sourcePaths))];
    // Keep the old manifest until every edit and deletion has succeeded.
    await target.saveManifest(current, sourcePaths);
    return true;
};

export { parseManifest, syncDeployment };
