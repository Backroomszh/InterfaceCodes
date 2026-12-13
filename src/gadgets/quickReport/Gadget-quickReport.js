/**
 * 在许可协议信息下方添加"举报该页面"按钮。
 * 举报对象为该页面的最新修订版本。
 * 仅在主命名空间显示，且排除包含特定分类的页面。
 */
(() => {
    'use strict';
    function addReportButton() {
        // 只在普通查看页面显示
        if (mw.config.get('wgAction') !== 'view') {
            return;
        }
        // 只对主命名空间生效（命名空间 ID 为 0）
        if (mw.config.get('wgNamespaceNumber') !== 0) {
            return;
        }
        const categories = mw.config.get('wgCategories', []);
        if (['索引', '功能性页面'].some(category => categories.includes(category))) {
            return;
        }
        const pageName = mw.config.get('wgPageName');
        const curRevisionId = mw.config.get('wgCurRevisionId');
        if (!pageName || !curRevisionId) {
            return;
        }
        // 防止重复添加
        if (document.getElementById('report-page-button')) {
            return;
        }
        // Report 扩展常见的参数名是 target 和 revid
        const reportUrl = mw.util.getUrl('Special:Report', {
            target: pageName,
            revid: curRevisionId, // 确保参数名是 revid
        });
        const $link = $('<a>').attr('href', reportUrl).text('举报该页面'); // 创建包含按钮的容器，确保独立成行且靠右显示
        const $buttonContainer = $('<div>').attr('id', 'report-page-button').append($link);
        const $copyright = $('#footer-info-copyright');
        const $target = $copyright.is('li') ? $copyright.closest('ul') : $copyright;
        const $footerInfo = $target.length ? $target : $('#footer-info');
        if ($footerInfo.length) {
            $footerInfo.after($buttonContainer);
        } else {
            $('#footer').first().prepend($buttonContainer);
        }
    }
    $(() => {
        mw.loader.using('mediawiki.util').done(addReportButton);
    });
})();
