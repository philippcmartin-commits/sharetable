import { afterEach, expect, it, vi } from 'vitest';
import { newId } from '@toastable/shared';
import { keepOpened, openedLast } from '../../src/jump/opened.ts';

afterEach(() => { vi.unstubAllGlobals(); });
const ids = Array.from({ length: 14 }, () => newId('table'));
it('remembers the last ones for each person, each once, and no more than are of use', () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } });
  for (const id of ids) keepOpened('usr1', id);
  keepOpened('usr1', ids[5] as (typeof ids)[number]);
  expect([openedLast('usr1').length, openedLast('usr1')[0], new Set(openedLast('usr1')).size, openedLast('usr2')]).toEqual([12, ids[5], 12, []]);
  kept.set('opened:usr1', '["../evil", 7, null]');
  expect(openedLast('usr1')).toEqual([]);
  kept.set('opened:usr1', 'no list');
  expect(openedLast('usr1')).toEqual([]);
});
it('does so for the visit in a browser that keeps nothing', () => {
  const refuse = (): never => { throw new Error('blocked'); };
  vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });
  keepOpened('usr3', ids[0] as (typeof ids)[number]);
  expect(openedLast('usr3')).toEqual([ids[0]]);
});
