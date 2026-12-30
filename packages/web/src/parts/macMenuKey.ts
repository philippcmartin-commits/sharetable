/**
 * On a Mac no key opens the menu that a right click opens, and browsers there send nothing for Shift+F10 either.
 * So this sends it, to whatever has the focus, as the browsers of other systems do.
 */
export function macMenuKey(): (() => void) | undefined {
  if (!/Macintosh/.test(navigator.userAgent)) return undefined;
  const onKey = (event: KeyboardEvent): void => {
    const at = document.activeElement;
    if (event.key !== 'F10' || !event.shiftKey || event.defaultPrevented || !at) return;
    event.preventDefault();
    const { left, bottom } = at.getBoundingClientRect();
    at.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: left, clientY: bottom }));
  };
  document.addEventListener('keydown', onKey);
  return () => { document.removeEventListener('keydown', onKey); };
}
