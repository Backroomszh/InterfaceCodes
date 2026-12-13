const planBuild = (paths: Array<string>) => {
    const artifacts: Map<string, string> = new Map();
    const wikiPages: Map<string, string> = new Map();
    return [...paths].sort().map(source => {
        const output = source.replace(/\.ts$/, '.js');
        const artifactKey = output.toLowerCase(); // Detect case-insensitive filesystem collisions everywhere.
        const title = output.split('/').at(-1)!.normalize('NFC').replace(/[_ ]+/g, ' ');
        const wikiKey = title[0]!.toUpperCase() + title.slice(1);
        const previous = artifacts.get(artifactKey) ?? wikiPages.get(wikiKey);
        if (previous !== undefined) {
            throw new Error(`Conflicting build outputs for ${previous} and ${source}: ${output}`);
        }
        artifacts.set(artifactKey, source);
        wikiPages.set(wikiKey, source);
        return { source, output };
    });
};

export { planBuild };
