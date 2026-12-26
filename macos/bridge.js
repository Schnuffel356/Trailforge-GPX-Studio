// The editor produces local Blob URLs for GPX and project backups.
// Forward their UTF-8 contents to the macOS Save panel before the URLs expire.
document.addEventListener('click', async (event) => {
    const link = event.target.closest?.('a[download]');
    if (!link || !link.href.startsWith('blob:')) return;
    event.preventDefault();
    try {
        const response = await fetch(link.href);
        if (!response.ok) throw new Error('Die Exportdatei konnte nicht gelesen werden.');
        const text = await response.text();
        window.webkit.messageHandlers.saveFile.postMessage({name: link.download, text});
    } catch (error) {
        window.alert((document.documentElement.lang === 'en' ? 'Save failed. ' : 'Speichern fehlgeschlagen. ') + error.message);
    }
}, true);
