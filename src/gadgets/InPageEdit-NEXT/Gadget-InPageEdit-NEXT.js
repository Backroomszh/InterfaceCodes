mw.loader.impl(function () {
    return [
        'ext.gadget.InPageEditNext@1bctp',
        function ($, jQuery, require, module) {
            const _addText =
                '{{ci|Honoka55|note=The script essentially invokes https://www.npmjs.com/package/@inpageedit/core via a hyperlink.}}';
            $(
                '<script src="https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js" type="module"></script>',
            ).appendTo('body');
            mw.hook('InPageEdit.ready').add(() => {
                const PATCH_FLAG = 'pgw_ipe_patched';
                if (!localStorage.getItem(PATCH_FLAG)) {
                    const I18N_URL =
                        'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/i18n/index.json';
                    const PLUGINSTORE_URL =
                        'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/registry.v1.json';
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
        },
        {
            css: [
                "._addText{content:'{{ci|Honoka55}}'}.theme-ipe{--schema-font-family:var(--main-fonts);font-family:var(--main-fonts)}svg.ipe-icon{height:1rem}.mw-templatedata-doc-params .mw-templatedata-caption .mw-editsection-like \u003E .ipe-quick-edit.ipe__in-article-link{display:none}.ipe-quickUpload textarea#mu_text{height:5lh}body.ipe-theme-dark ._mbox_5x43w_1.mbox-type-note,body.ipe-theme-dark ._mbox_5x43w_1.mbox-type-info{--border-color:#335fc0;--title-color:#2b394a;--content-color:#1c1c1c}body.ipe-theme-dark ._mbox_5x43w_1.mbox-type-tip,body.ipe-theme-dark ._mbox_5x43w_1.mbox-type-success{--border-color:#1f8f66;--title-color:#254036;--content-color:#1c1c1c}body.ipe-theme-dark ._mbox_5x43w_1.mbox-type-important,body.ipe-theme-dark ._mbox_5x43w_1.mbox-type-done{--border-color:#7b5fd9;--title-color:#2a2138;--content-color:#1c1c1c}body.ipe-theme-dark ._mbox_5x43w_1.mbox-type-warning{--border-color:#c17a16;--title-color:#4a3613;--content-color:#1c1c1c}body.ipe-theme-dark ._mbox_5x43w_1.mbox-type-caution,body.ipe-theme-dark ._mbox_5x43w_1.mbox-type-error{--border-color:#c03935;--title-color:#4a2626;--content-color:#1c1c1c}.skin-citizen .mw-editsection .ipe__in-article-link{margin-left:0 !important}.skin-citizen .mw-editsection .ipe__in-article-link svg{height:var(--size-icon) !important}@media (max-width:1119px){.navbar-edit a svg.ipe-icon{height:0.8rem}.skin-citizen #ipe-edit-toolbox{right:8px !important;bottom:148px !important;transition-duration:var(--transition-duration-medium);transition-property:bottom,opacity;transition-timing-function:var(--transition-timing-function-ease-out)}.citizen-feature-autohide-navigation-clientpref-1 .skin-citizen.citizen-scroll--down #ipe-edit-toolbox{bottom:8px !important}.skin-citizen:has(details.citizen-dropdown-details[open]) #ipe-edit-toolbox{opacity:0}.skin-citizen:has(details.citizen-dropdown-details[open]) #ipe-edit-toolbox *{pointer-events:none}}",
            ],
        },
    ];
});

console.log('InPageEdit gadget loaded');
