/**
 * Site integration for InPageEdit.
 * Credit: Honoka55. The core module is distributed as @inpageedit/core.
 */
$(() => {
    mw.hook('InPageEdit.ready').add(() => {
        const PATCH_FLAG = 'pgw_ipe_patched';
        if (!localStorage.getItem(PATCH_FLAG)) {
            const I18N_URL =
                'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/i18n/index.json';
            const PLUGINSTORE_URL =
                'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/registry.v2.json';
            const openReq = indexedDB.open('InPageEdit');
            openReq.onerror = () => {
                console.error('[IPE] Failed to open IndexedDB');
            };
            openReq.onsuccess = () => {
                const db = openReq.result;
                if (!db.objectStoreNames.contains('preferences')) {
                    return;
                }
                const tx = db.transaction('preferences', 'readwrite');
                const st = tx.objectStore('preferences');
                let touched = false;
                const getI18nReq = st.get('i18n.index_url');
                getI18nReq.onsuccess = () => {
                    const record = getI18nReq.result;
                    if (!record || record.value !== I18N_URL) {
                        st.put(
                            { time: Date.now(), value: I18N_URL, version: undefined },
                            'i18n.index_url',
                        );
                        touched = true;
                    }
                };
                const getPluginStoreReq = st.get('pluginStore.registries');
                getPluginStoreReq.onsuccess = () => {
                    const record = getPluginStoreReq.result;
                    if (!record) {
                        st.put(
                            {
                                time: Date.now(),
                                value: [PLUGINSTORE_URL],
                                version: undefined,
                            },
                            'pluginStore.registries',
                        );
                        touched = true;
                    } else if (
                        Array.isArray(record.value) &&
                        !record.value.includes(PLUGINSTORE_URL)
                    ) {
                        record.value.push(PLUGINSTORE_URL);
                        record.time = Date.now();
                        st.put(record, 'pluginStore.registries');
                        touched = true;
                    }
                };
                tx.oncomplete = () => {
                    if (touched) {
                        localStorage.setItem(PATCH_FLAG, '1');
                    }
                };
                tx.onerror = () => {
                    console.error('[IPE] Failed to update preferences');
                };
            };
        }
        const uploadModalObserver = new MutationObserver(() => {
            const $description = $('.ipe-quickUpload textarea#mu_text');
            if ($description.length && !$description.val().trim()) {
                $description.val('== Summary ==\n{{fi|s=}}\n== Licensing ==\n{{Fairuse}}');
            }
        });
        uploadModalObserver.observe(document.body, { childList: true, subtree: true });
        if (mw.config.get('skin') === 'citizen' && $('.mw-editsection').length) {
            const editsectionObserver = new MutationObserver(() => {
                const $editLinks = $('.mw-editsection .ipe__in-article-link');
                if (!$editLinks.length) {
                    return;
                }
                $editLinks.each((_, el) => {
                    const $el = $(el);
                    if (!$el.hasClass('cdx-button')) {
                        $el.addClass(
                            'cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet cdx-button--icon-only',
                        );
                    }
                });
                if (!$('.mw-editsection .ipe__in-article-link:not(.cdx-button)').length) {
                    editsectionObserver.disconnect();
                }
            });
            editsectionObserver.observe(document.body, { childList: true, subtree: true });
        }
    });

    const script = document.createElement('script');
    script.type = 'module';
    script.src = 'https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js';
    document.body.append(script);
});
