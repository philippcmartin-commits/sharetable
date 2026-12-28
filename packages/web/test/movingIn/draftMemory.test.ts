import { beforeEach, expect, it, vi } from 'vitest';
import { newId } from '@sharetable/shared';
import { draftMemory } from '../../src/movingIn/files/draftMemory.ts';

const [tab, browser] = [new Map<string, string>(), new Map<string, string>()];
const storage = (kept: Map<string, string>) => ({ getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, text: string) => { kept.set(key, text); }, removeItem: (key: string) => { kept.delete(key); } });
const workspaceId = newId('workspace');
const [first, second] = [newId('import'), newId('import')];
beforeEach(() => { tab.clear(); browser.clear(); vi.stubGlobal('sessionStorage', storage(tab)); vi.stubGlobal('localStorage', storage(browser)); });

it('knows the draft of this tab, and the oldest of the others', () => {
  const memory = draftMemory('usrA', workspaceId, 'csv');
  memory.begin(first);
  memory.begin(second);
  expect([memory.current(), memory.oldest()]).toEqual([second, { id: first, workspaceId }]);
  memory.forget(first);
  expect([memory.current(), memory.oldest()]).toEqual([second, null]);
  memory.forget(second);
  expect([tab.size, browser.size]).toEqual([0, 0]);
});
it('keeps people, workspaces and kinds apart', () => {
  draftMemory('usrA', workspaceId, 'csv').begin(first);
  expect([draftMemory('usrB', workspaceId, 'csv').current(), draftMemory('usrB', workspaceId, 'csv').oldest(), draftMemory('usrA', newId('workspace'), 'csv').current(), draftMemory('usrA', workspaceId, 'zip').current()]).toEqual([null, null, null, null]);
});
it('lives with nonsense in the storage, and without a storage', () => {
  browser.set('imports-usrA', '[null, 3, {"id": "app1"}, {"id": 4}]');
  tab.set(`import-csv-usrA-${workspaceId}`, '../../admin');
  const memory = draftMemory('usrA', workspaceId, 'csv');
  expect([memory.current(), memory.oldest()]).toEqual([null, null]);
  const broken = { getItem: () => { throw new Error('off'); }, setItem: () => { throw new Error('off'); }, removeItem: () => { throw new Error('off'); } };
  vi.stubGlobal('sessionStorage', broken); vi.stubGlobal('localStorage', broken);
  expect(() => { memory.begin(first); memory.forget(first); }).not.toThrow();
  expect([memory.current(), memory.oldest()]).toEqual([null, null]);
});
