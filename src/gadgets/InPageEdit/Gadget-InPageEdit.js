/**
 * Site integration for InPageEdit NEXT.
 * Credit: Honoka55.
 */
(window.__IPE_MODULES__ ??= []).push({
    name: 'backroomszh-site-defaults',
    apply({ preferences }) {
        preferences.lock('loader', { analytics: false });
        preferences.setDefaults('market', {
            registryMirror:
                'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/registry.v2.json',
        });
        preferences.setDefaults('quickUpload', {
            defaultDescription: '== Summary ==\n{{fi|s=}}\n== Licensing ==\n{{Fairuse}}',
        });
    },
});

document.head.append(
    Object.assign(document.createElement('script'), {
        src: 'https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js',
        type: 'module',
    }),
);
