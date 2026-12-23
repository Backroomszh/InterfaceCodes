/**
 * Support "class=tpl-copy" on syntaxhighlight blocks.
 *
 * See also: [[MediaWiki:Gadget-site-tpl-copy.css]]
 * Source: https://www.mediawiki.org/wiki/MediaWiki:Gadget-site-tpl-copy.js
 */

(() => {
    if (typeof navigator.clipboard?.writeText !== 'function') {
        return;
    }

    const copyLabel = 'Copy';
    const resetTimers = new WeakMap();
    // Avoid submitting the edit form if this button is used in a preview.
    const $button = $('<button>')
        .attr('type', 'button')
        .text(copyLabel)
        .on('click', async function () {
            const pre = this.closest('.tpl-copy')?.querySelector('pre');
            if (!pre) {
                return;
            }
            try {
                await navigator.clipboard.writeText(pre.textContent.trim());
            } catch {
                return;
            }

            this.textContent = 'Copied!';
            clearTimeout(resetTimers.get(this));
            resetTimers.set(
                this,
                setTimeout(() => {
                    this.textContent = copyLabel;
                    resetTimers.delete(this);
                }, 5000),
            );
        });

    mw.hook('wikipage.content').add($content => {
        $content
            .find('.tpl-copy:not(.tpl-copy--bound)')
            .append($button.clone(true))
            .addClass('tpl-copy--bound');
    });
})();
