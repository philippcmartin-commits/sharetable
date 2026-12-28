/** What would be lost if the page were closed now: something typed, or a change on its way. */
const reasons = new Map<symbol, (() => void) | undefined>();
let isLetGo = false;
const ask = (event: BeforeUnloadEvent): void => {
  event.preventDefault();
  for (const hurry of [...reasons.values()]) hurry?.();
};
/** Whether something would be lost. */
export const isPageHeld = (): boolean => reasons.size > 0;
/** The person has decided to leave all the same. */
export function letPageGo(): void { isLetGo = true; reasons.clear(); globalThis.removeEventListener?.('beforeunload', ask); }
/** The browser asks before it closes the page, until the answer is called. Without a reason it doesn't even listen, so that "back" stays quick. `hurry`: what still waits is sent while it asks. */
export function holdPage(hurry?: () => void): () => void {
  if (isLetGo) return () => {};
  const reason = Symbol('reason');
  if (reasons.size === 0) globalThis.addEventListener?.('beforeunload', ask);
  reasons.set(reason, hurry);
  return () => { if (reasons.delete(reason) && reasons.size === 0) globalThis.removeEventListener?.('beforeunload', ask); };
}
/** Somebody is in the middle of something: it is being written or on its way. What is on the screen shouldn't go away by itself then. A search doesn't count, it stays where it is. */
export function isWriting(): boolean {
  const at = document.activeElement;
  const isText = at instanceof HTMLTextAreaElement || (at instanceof HTMLInputElement && at.type !== 'search' && at.type !== 'checkbox') || (at instanceof HTMLElement && at.isContentEditable);
  return isPageHeld() || isText;
}
