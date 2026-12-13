import { rm, mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { transformFile } from '@swc/core';
import FastGlob from 'fast-glob';
import { transform } from 'lightningcss';
import { generateDefinition } from './definition';
import { planBuild } from './plan';

const SRC_DIR = resolve('src');
const DIST_DIR = resolve('dist');
const banner = `/**
 * -------------------------------------------------------------------------
 * !!! DON'T MODIFY THIS PAGE MANUALLY, YOUR CHANGES WILL BE OVERWRITTEN !!!
 * !!!   Repository URL: https://github.com/Backroomszh/InterfaceCodes   !!!
 * -------------------------------------------------------------------------
 */`;

type FileProcessor = (file: string) => Promise<Uint8Array | string>;

const transpileScript: FileProcessor = async file => {
    const { code } = await transformFile(file);
    return code;
};

const transpileCss: FileProcessor = async file => {
    const source = await readFile(file);
    const { code } = transform({
        filename: file,
        code: Buffer.from(source),
        minify: true,
        sourceMap: false,
    });
    return code;
};

const wrapCode = (code: Uint8Array | string): Uint8Array => {
    const encoder = new TextEncoder();

    const prefix = encoder.encode(`${banner}\n\n/* <nowiki> */\n\n`),
        suffix = encoder.encode('\n\n/* </nowiki> */');

    const body = typeof code === 'string' ? encoder.encode(code) : code;

    return new Uint8Array([...prefix, ...body, ...suffix]);
};

const build = async () => {
    const plan = planBuild(
        await FastGlob(['gadgets/*/Gadget-*.{js,ts,css}', 'global/*.{js,ts,css}'], {
            cwd: SRC_DIR,
        }),
    );
    const definition = await generateDefinition(new Set(plan.map(({ output }) => output)));

    // Validate the complete plan before removing or writing any build output.
    await rm(DIST_DIR, { recursive: true, force: true });
    await mkdir(resolve(DIST_DIR, 'gadgets'), { recursive: true });
    await writeFile(resolve(DIST_DIR, 'gadgets/Gadgets-definition'), definition);
    await Promise.all(
        plan.map(async ({ source, output }) => {
            const outFile = resolve(DIST_DIR, output);
            const process = source.endsWith('.css') ? transpileCss : transpileScript;
            const code = wrapCode(await process(resolve(SRC_DIR, source)));
            await mkdir(dirname(outFile), { recursive: true });
            await writeFile(outFile, code);
        }),
    );
};

export { build };
