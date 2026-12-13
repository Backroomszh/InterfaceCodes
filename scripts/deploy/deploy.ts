import { Mwn } from 'mwn';
import 'dotenv/config';
import { formatSummary, getGitInfo } from './summary';
import { parseManifest, syncDeployment } from './sync';
import { contentHash } from './utils';

const deploy = async () => {
    const bot = await Mwn.init({
        apiUrl: 'https://mirror.backroomszh.org/w/api.php',
        userAgent: `${process.env['USERAGENT']} (Github Actions; Saoutax-bot)`,
        username: 'MisakaNetwork@MisakaNetwork',
        password: process.env['PASSWORD']!,
        maxRetries: 20,
    });

    const readContent = async (title: string): Promise<string | null> => {
        const data = await bot.read(title, { rvprop: ['content'], redirects: false });
        if ('missing' in data) {
            return null;
        }
        const content = data.revisions?.[0]?.content;
        if (typeof content !== 'string') {
            throw new TypeError(`Could not read the current content of ${title}`);
        }
        return content;
    };

    const manifestTitle = 'MediaWiki:Deployment.json';
    const previous = parseManifest(await readContent(manifestTitle));
    const changed = await syncDeployment(previous, await contentHash(), {
        read: readContent,
        async save(title, content, sourcePaths) {
            const summary = formatSummary(await getGitInfo(sourcePaths));
            await bot.save(title, content, summary, { bot: true, tags: 'Bot' });
        },
        async remove(title) {
            await bot.delete(title, 'Git deployment: remove a retired gadget asset', {
                assert: 'user',
            });
            console.log(`Deleted retired gadget asset: ${title}`);
        },
        async saveManifest(manifest, sourcePaths) {
            const summary = sourcePaths.length
                ? formatSummary(await getGitInfo(sourcePaths))
                : 'Git deployment metadata update';
            await bot.save(manifestTitle, JSON.stringify(manifest), summary, {
                bot: true,
                tags: 'Bot',
            });
        },
    });
    if (!changed) {
        console.log('No changes detected, skipping deploy.');
    }
};

export { deploy };
