document.addEventListener('click', async event => {
  const link = event.target.closest?.('a');
  if (!link) return;
  if (link.protocol === 'https:') {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return;
  }
  if (!link.download || link.protocol !== 'blob:' || !window.showSaveFilePicker) return;
  event.preventDefault();
  try {
    const data = fetch(link.href).then(response => response.blob());
    const handle = await window.showSaveFilePicker({suggestedName: link.download});
    const blob = await data;
    const stream = await handle.createWritable();
    await stream.write(blob);
    await stream.close();
  } catch (error) {
    if (error.name === 'AbortError') return;
    if (error.name === 'SecurityError' || error.name === 'NotSupportedError') {
      const fallback = link.cloneNode(true);
      document.body.append(fallback);
      fallback.addEventListener('click', e => e.stopPropagation(), {once:true});
      fallback.click();
      fallback.remove();
      return;
    }
    alert((document.documentElement.lang === 'en' ? 'Save failed. ' : 'Speichern fehlgeschlagen. ') + error.message);
  }
});
