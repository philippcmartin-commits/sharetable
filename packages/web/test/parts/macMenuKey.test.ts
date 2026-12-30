import { afterEach, expect, it, vi } from 'vitest';
import { macMenuKey } from '../../src/parts/macMenuKey.ts';

afterEach(() => { vi.unstubAllGlobals(); });
function on(userAgent: string) {
  const [page, focused] = [new EventTarget(), new EventTarget()];
  const opened: Event[] = [];
  focused.addEventListener('contextmenu', (event) => { opened.push(event); });
  vi.stubGlobal('navigator', { userAgent });
  vi.stubGlobal('MouseEvent', Event);
  vi.stubGlobal('document', Object.assign(page, { activeElement: Object.assign(focused, { getBoundingClientRect: () => ({ left: 5, bottom: 9 }) }) }));
  const stop = macMenuKey();
  const press = (key: string, shiftKey: boolean): void => { page.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key, shiftKey })); };
  return { opened, stop, press };
}
it('on a Mac, Shift and F10 open the menu of what has the focus, and only they do', () => {
  const { opened, stop, press } = on('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/150');
  press('F10', false);
  press('F9', true);
  expect(opened).toHaveLength(0);
  press('F10', true);
  expect(opened).toHaveLength(1);
  stop?.();
  press('F10', true);
  expect(opened).toHaveLength(1);
});
it('elsewhere the browser does that by itself, and there are never two menus', () => {
  const { opened, press } = on('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150');
  press('F10', true);
  expect(opened).toHaveLength(0);
});
