import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const stored = new Map<string, string>();
const memory = (kept: Map<string, string>) => ({ getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); }, removeItem: (key: string) => { kept.delete(key); } });
const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
const [first, second] = [new Map<string, string>(), new Map<string, string>()];
/** The page is loaded again, or another tab is opened: only what the browser keeps is left. */
async function open(tab = first): Promise<typeof import('../../src/extensions/frame/lastTime.ts')> {
  vi.resetModules();
  vi.stubGlobal('sessionStorage', memory(tab));
  return import('../../src/extensions/frame/lastTime.ts');
}
beforeEach(() => {
  vi.useFakeTimers();
  stored.clear();
  page.visibilityState = 'visible';
  vi.stubGlobal('localStorage', memory(stored));
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', new EventTarget());
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('asks after a page that froze with everything in it, at once in the same tab and later in others', async () => {
  (await open()).markRunning('exl1');
  // Nothing was called any more: the page stands still and is loaded again.
  vi.clearAllTimers();
  expect((await open()).gotStuck('exl1')).toBe(true);
  expect((await open()).gotStuck('exl2')).toBe(false);
  const other = await open(second);
  expect(other.gotStuck('exl1'), 'It could still run in the first tab').toBe(false);
  vi.advanceTimersByTime(13_000);
  expect(other.gotStuck('exl1')).toBe(true);
});
it('does not ask while it runs elsewhere, nor after it was left', async () => {
  const running = await open();
  const leave = running.markRunning('exl1');
  vi.advanceTimersByTime(60_000);
  expect((await open(second)).gotStuck('exl1')).toBe(false);
  leave();
  expect((await open()).gotStuck('exl1')).toBe(false);
});
it('has no mark in the background, where a browser may end a page without a word', async () => {
  const { markRunning } = await open();
  markRunning('exl1');
  page.visibilityState = 'hidden';
  page.dispatchEvent(new Event('visibilitychange'));
  vi.clearAllTimers();
  expect((await open()).gotStuck('exl1')).toBe(false);
});
it('remembers that it hung, also when the frame is cleaned up afterwards once more', async () => {
  const { markRunning, noteStuck, forgetStuck, freeIn } = await open();
  const leave = markRunning('exl1');
  leave();
  noteStuck('exl1');
  leave();
  const again = await open(second);
  expect(again.gotStuck('exl1')).toBe(true);
  // The browser still ends the one that hung, and until then a new one would hang too.
  expect(freeIn('exl2')).toBeGreaterThan(9000);
  expect(again.freeIn('exl1')).toBeGreaterThan(9000);
  vi.advanceTimersByTime(12_000);
  expect(freeIn('exl2')).toBe(0);
  forgetStuck('exl1');
  expect(again.gotStuck('exl1')).toBe(false);
});
