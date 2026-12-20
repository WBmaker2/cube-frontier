/**
 * Runs `save` when the page stops being visible (tab switched or closed, Chromebook lid shut, app backgrounded).
 * `pagehide` covers browsers that skip visibilitychange on close. Returns a function that removes both listeners.
 */
export function saveOnHide(save: () => void, doc: Document = document, win: Window = window): () => void {
  const onVis = () => { if (doc.visibilityState === 'hidden') save(); };
  const onHide = () => save();
  doc.addEventListener('visibilitychange', onVis);
  win.addEventListener('pagehide', onHide);
  return () => { doc.removeEventListener('visibilitychange', onVis); win.removeEventListener('pagehide', onHide); };
}
