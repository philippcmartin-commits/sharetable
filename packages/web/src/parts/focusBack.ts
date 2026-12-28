/** The page itself, for a focus that has nowhere else to go. */
export const focusPage = (): void => { document.getElementById('main')?.focus({ preventScroll: true }); };

/** After a change is drawn. Whoever went somewhere else before that stays there, or their next key would land in a place they don't look at. */
export function focusSoon(move: () => void): void {
  const before = document.activeElement;
  requestAnimationFrame(() => { const now = document.activeElement; if (now === before || now === null || now === document.body) move(); });
}

/** When a window or a panel closes: back to where the focus was. If that is gone or hidden, to the page, never to nowhere. Does nothing if something else has the focus by now. */
export function giveFocusBack(...places: (Element | null)[]): void {
  const isLost = (): boolean => document.activeElement === null || document.activeElement === document.body;
  for (const place of places) {
    if (!isLost()) return;
    if (place instanceof HTMLElement && place !== document.body && place.isConnected) place.focus({ preventScroll: true });
  }
  if (isLost()) focusPage();
}
