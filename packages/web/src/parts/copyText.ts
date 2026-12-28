import { t } from '@sharetable/shared';

/** What to say when `copyText` answered false and the text is selected. */
export const COPY_BY_HAND = t('Copying didn\'t work. The text is selected now, so you can copy it with Ctrl+C.');
/**
 * Puts a text on the clipboard. false: the browser doesn't allow it, or can't, for example on a page without https.
 * Then the text in `place` is selected, so that only the key is missing.
 */
export async function copyText(text: string, place?: Element | null): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    if (place instanceof HTMLInputElement) { place.focus(); place.select(); } else if (place) getSelection()?.selectAllChildren(place);
    return false;
  }
}
/** Several kinds of the same thing, like cells with their text. Takes the way that also works without https, and there only the kind `text/plain` if the browser refuses it. */
export async function copyKinds(kinds: Readonly<Record<string, string>>): Promise<boolean> {
  let isDone = false;
  const fill = (event: ClipboardEvent): void => {
    event.preventDefault();
    event.stopImmediatePropagation();
    for (const [kind, text] of Object.entries(kinds)) event.clipboardData?.setData(kind, text);
    isDone = event.clipboardData !== null;
  };
  document.addEventListener('copy', fill, { capture: true });
  // Old, but the only way for more than plain text on a page without https.
  try { document.execCommand('copy'); } catch { /* Then the other way. */ } finally { document.removeEventListener('copy', fill, { capture: true }); }
  return isDone || copyText(kinds['text/plain'] ?? '');
}
