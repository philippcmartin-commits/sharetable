import { afterEach, expect, it, vi } from 'vitest';
import { isSidebarClosed, keepSidebar } from '../../src/shell/keptSidebar.ts';

afterEach(() => { vi.unstubAllGlobals(); });
it('remembers for each person whether the sidebar is closed', () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } });
  keepSidebar('usr1', false);
  expect([isSidebarClosed('usr1'), isSidebarClosed('usr2')]).toEqual([true, false]);
  keepSidebar('usr1', true);
  expect(isSidebarClosed('usr1')).toBe(false);
});
it('does so for the visit in a browser that keeps nothing', () => {
  const refuse = (): never => { throw new Error('blocked'); };
  vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });
  keepSidebar('usr3', false);
  expect(isSidebarClosed('usr3')).toBe(true);
});
