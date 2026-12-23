/* Make red links open the missing page instead of its edit form. */
(() => {
    const isRedlinkParameter = ([name, value]) =>
        (name === 'action' && value === 'edit') || (name === 'redlink' && value === '1');

    const updateLinks = () => {
        document.querySelectorAll('a.new[href]').forEach(link => {
            if (!link.getAttribute('href')) {
                return;
            }
            let url;
            try {
                url = new URL(link.href);
            } catch {
                return;
            }
            const parameters = Array.from(url.searchParams);
            const retained = parameters.filter(parameter => !isRedlinkParameter(parameter));
            if (retained.length !== parameters.length) {
                url.search = new URLSearchParams(retained).toString();
                link.href = url.href;
            }
        });
    };

    mw.loader.using('jquery', () => $(updateLinks));
})();
