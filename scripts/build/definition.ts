import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { load } from 'js-yaml';
import type { GadgetConfig, GadgetOption, GadgetList, GadgetSetting } from '@/types/gadgets';

/**
 * Loads gadget definitions from YAML files
 *
 * @returns definitions
 */
const getDefinitions = async () => {
    const basePath = resolve('src/gadgets'),
        entries = await readdir(basePath, { withFileTypes: true });

    const result = await Promise.all(
        entries
            .filter(e => e.isDirectory())
            .map(async dir => {
                const { name } = dir,
                    dirPath = join(basePath, name);

                try {
                    const yamlContent = await readFile(join(dirPath, 'definition.yaml'), 'utf8');
                    const content = load(yamlContent) as (GadgetConfig & GadgetOption) | undefined;
                    if (
                        !content ||
                        typeof content.enable !== 'boolean' ||
                        !Array.isArray(content.files) ||
                        content.files.some(
                            file =>
                                typeof file !== 'string' ||
                                !/^Gadget-[^/\\]+\.(?:js|css)$/.test(file),
                        )
                    ) {
                        throw new Error(
                            'Expected a boolean enable flag and a list of Gadget-*.js or Gadget-*.css output filenames',
                        );
                    }
                    const { enable, files, ...config } = content;

                    return {
                        name,
                        config,
                        option: {
                            enable,
                            files,
                        },
                    };
                } catch (err) {
                    throw new Error(
                        `[Gadget:${name}] Failed to load definition: ${(err as Error).message}`,
                        { cause: err },
                    );
                }
            }),
    );

    return result.filter(Boolean) as Array<GadgetSetting>;
};

/**
 * Parse gadget definition configs and generate its text
 *
 * @param definitionSettings - Array of gadget settings containing configuration and options
 * @returns A promise that resolves to a record mapping gadget names to their definition strings
 */
const parseDefinitions = (definitions: Array<GadgetSetting>) => {
    const result: Record<string, string> = {};

    for (const { name, config, option } of definitions) {
        if (!option.enable) {
            continue;
        }

        const parts = Object.entries(config).flatMap(([key, value]) => {
            if (value === true) {
                return [key];
            }

            if (Array.isArray(value) && value.length) {
                return [`${key}=${value.join(',')}`];
            }

            if (typeof value === 'string') {
                return [`${key}=${value}`];
            }

            return [];
        });

        const files = option.files.map(file => file.replace(/^Gadget-/, '')).join('|');

        result[name] = `* ${name}[${parts.join('|')}]|${files}`;
    }

    return result;
};

/**
 * Generate MediaWiki:Gadgets-definition content based on Gadgets-definition-list.yaml
 *
 * @returns MediaWiki:Gadgets-definition content
 */
const validateDefinitionList = (
    definitions: Array<GadgetSetting>,
    list: GadgetList,
    artifacts: ReadonlySet<string>,
) => {
    if (!Array.isArray(list) || !list.length) {
        throw new Error('Gadgets-definition-list.yaml must contain at least one section');
    }
    const byName = new Map(definitions.map(entry => [entry.name, entry]));
    const seen: Set<string> = new Set();
    for (const section of list) {
        if (
            !section ||
            typeof section.section !== 'string' ||
            !section.section.trim() ||
            !Array.isArray(section.gadgets)
        ) {
            throw new Error('Invalid section in Gadgets-definition-list.yaml');
        }
        for (const name of section.gadgets) {
            const gadget = byName.get(name);
            if (!gadget) {
                throw new Error(`Unknown gadget in Gadgets-definition-list.yaml: ${name}`);
            }
            if (seen.has(name)) {
                throw new Error(`Gadget is listed more than once: ${name}`);
            }
            seen.add(name);
            if (gadget.option.enable) {
                if (!gadget.option.files.length) {
                    throw new Error(`[Gadget:${name}] Enabled gadget has no files`);
                }
                for (const file of gadget.option.files) {
                    if (!artifacts.has(`gadgets/${name}/${file}`)) {
                        throw new Error(`[Gadget:${name}] Missing build output: ${file}`);
                    }
                }
            }
        }
    }
    for (const gadget of definitions) {
        if (gadget.option.enable && !seen.has(gadget.name)) {
            throw new Error(
                `Enabled gadget is missing from Gadgets-definition-list.yaml: ${gadget.name}`,
            );
        }
    }
};

const generateDefinition = async (artifacts: ReadonlySet<string>) => {
    const definitions = await getDefinitions();
    const listPath = resolve('src/gadgets/Gadgets-definition-list.yaml');
    const list = load(await readFile(listPath, 'utf8')) as GadgetList;
    validateDefinitionList(definitions, list, artifacts);
    const parsed = parseDefinitions(definitions);

    let result = '';
    for (const section of list) {
        result += `== ${section.section} ==\n`;
        for (const name of section.gadgets) {
            if (parsed[name]) {
                result += parsed[name] + '\n';
            }
        }
        result += '\n';
    }
    return result;
};

export { generateDefinition, validateDefinitionList };
