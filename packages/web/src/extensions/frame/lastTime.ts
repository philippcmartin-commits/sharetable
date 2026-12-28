/**
 * Whether an extension got stuck when it ran here the last time. A browser that keeps frame and app in one process freezes with it, and then nobody can note
 * anything any more. So a mark is made before it starts, renewed while it runs and taken away when it ends. One that is left tells of a page that never came to that.
 */
interface Mark { tab: string; at: number; hung?: true }
const RENEW_MS = 4000;
/** Older than this, and nobody renews it any more. */ const OLD_MS = 12_000;
const keyOf = (place: string): string => `extension ${place}`; // no text

let tab: string | null = null;
/** The same after the page was loaded again, so somebody who does that because everything stands still is asked at once. */
function thisTab(): string {
  if (tab) return tab;
  try { tab = sessionStorage.getItem('tab'); if (!tab) sessionStorage.setItem('tab', tab = crypto.getRandomValues(new Uint32Array(2)).join('-')); } catch { tab = '-'; }
  return tab;
}
function read(place: string): Mark | null { try { return JSON.parse(localStorage.getItem(keyOf(place)) ?? 'null') as Mark | null; } catch { return null; } }
function write(place: string, mark: Mark | null): void {
  try { if (mark) localStorage.setItem(keyOf(place), JSON.stringify(mark)); else localStorage.removeItem(keyOf(place)); } catch { /* Then nobody is asked. */ }
}

export function gotStuck(place: string): boolean {
  const mark = read(place);
  return mark !== null && (mark.hung === true || mark.tab === thisTab() || Date.now() - mark.at > OLD_MS);
}
/** A browser ends the program behind a frame that hangs only some seconds after the frame is gone (Chrome 159: ten). A new frame would get the same program and hang too. */
const ENDING_MS = 11_000;
let endedAt = 0;
/** It hung, and this browser was able to end it. */
export const noteStuck = (place: string): void => { endedAt = Date.now(); write(place, { tab: thisTab(), at: endedAt, hung: true }); };
/** How long to wait before a frame can begin here. Extensions can share a program, so it counts for all of them. */
export function freeIn(place: string): number {
  const mark = read(place);
  return Math.max(0, Math.max(endedAt, mark?.hung ? mark.at : 0) + ENDING_MS - Date.now());
}
/** Somebody wants to see it anyway, or it ended in some other way. */
export const forgetStuck = (place: string): void => { write(place, null); };

/** From before it starts until the answer is called. In the background a browser may end a page without a word, so there is no mark then. */
export function markRunning(place: string): () => void {
  const mark = (): void => { write(place, document.visibilityState === 'hidden' ? null : { tab: thisTab(), at: Date.now() }); };
  const leave = (): void => { write(place, null); };
  mark();
  const timer = setInterval(mark, RENEW_MS);
  document.addEventListener('visibilitychange', mark);
  window.addEventListener('pagehide', leave);
  let isOver = false;
  return () => {
    // Called again when the frame leaves the page, and by then there may be a note that it hung.
    if (isOver) return;
    isOver = true;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', mark);
    window.removeEventListener('pagehide', leave);
    leave();
  };
}
