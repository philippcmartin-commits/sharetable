import type { BaseDescription, SyncView } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { tiedTo } from '../../src/syncs/tied.ts';

type SyncId = SyncView['id'];
const sync = (name: string, links: string[] = [], more: object = {}): SyncView => ({
  id: `snc${name}`, source: { baseId: 'appSource' }, copy: { baseId: 'appCopy', tableId: `tbl${name}` }, keeper: { id: 'usrA' }, isMine: false,
  fields: links.map((to) => ({ fieldId: `fld${name}${to}`, how: 'link' })), ...more }) as unknown as SyncView;
const copies = { tables: [{ fields: ['AB', 'BC', 'EB', 'FB'].map((pair) => ({ id: `fld${pair}`, type: 'link', options: { tableId: `tbl${pair[1]}` } })) }] } as unknown as BaseDescription;
const names = (all: SyncView[], id: string) => tiedTo(all, `snc${id}` as SyncId, copies).map((one) => one.id.slice(3)).sort();

it('finds everything that hangs together by links, from each end and over several steps', () => {
  const all = [sync('A', ['B']), sync('B', ['C']), sync('C'), sync('D')];
  expect([names(all, 'A'), names(all, 'C'), names(all, 'D')]).toEqual([['A', 'B', 'C'], ['A', 'B', 'C'], ['D']]);
});
it('leaves out what comes from another base or belongs to somebody else', () => {
  const all = [sync('B'), sync('E', ['B'], { source: { baseId: 'appOther' } }), sync('F', ['B'], { keeper: { id: 'usrB' } })];
  expect(names(all, 'B')).toEqual(['B']);
  expect(names(all, 'Gone')).toEqual([]);
});
