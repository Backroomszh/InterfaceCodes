import { expect, test } from 'vitest';
import type { GadgetSetting } from '@/types/gadgets';
import { validateDefinitionList } from '../../scripts/build/definition';
import { planBuild } from '../../scripts/build/plan';

const gadget = (name: string, enable = true): GadgetSetting => ({
    name,
    option: { enable, files: [`Gadget-${name}.js`] },
    config: {
        ResourceLoader: true,
        hidden: false,
        default: false,
        type: 'general',
        rights: [],
        dependencies: [],
    },
});
const list = [{ section: 'User', gadgets: ['Test'] }];
const files = new Set(['gadgets/Test/Gadget-Test.js']);

test('maps a TypeScript source to a JavaScript output before validation', () => {
    const plan = planBuild(['gadgets/Test/Gadget-Test.ts']);
    expect(plan).toEqual([
        { source: 'gadgets/Test/Gadget-Test.ts', output: 'gadgets/Test/Gadget-Test.js' },
    ]);
    expect(() =>
        validateDefinitionList([gadget('Test')], list, new Set(plan.map(x => x.output))),
    ).not.toThrow();
});

test.each([
    ['gadgets/Test/Gadget-Test.ts', 'gadgets/Test/Gadget-Test.js'],
    ['global/Common.js', 'global/Common.ts'],
    ['gadgets/One/Gadget-X.js', 'gadgets/Two/Gadget-X.ts'],
    ['gadgets/One/Gadget-X_Y.js', 'gadgets/Two/Gadget-X Y.ts'],
    ['gadgets/One/Gadget-X.js', 'gadgets/One/Gadget-x.js'],
])('rejects colliding outputs from %s and %s', (a, b) => {
    expect(() => planBuild([a, b])).toThrow(/Conflicting build outputs/);
});

test('rejects unknown, duplicate, and unlisted enabled gadgets', () => {
    expect(() => validateDefinitionList([], list, files)).toThrow(/Unknown gadget/);
    expect(() => validateDefinitionList([gadget('Test')], [...list, ...list], files)).toThrow(
        /listed more than once/,
    );
    expect(() => validateDefinitionList([gadget('Test'), gadget('Other')], list, files)).toThrow(
        /missing from Gadgets-definition-list/,
    );
});

test('rejects enabled references outside the matching gadget directory, not disabled entries', () => {
    expect(() =>
        validateDefinitionList([gadget('Test')], list, new Set(['gadgets/Other/Gadget-Test.js'])),
    ).toThrow(/Missing build output/);
    expect(() => validateDefinitionList([gadget('Test', false)], list, new Set())).not.toThrow();
});
