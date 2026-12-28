import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Id, TrashItem } from '@sharetable/shared';
import { filterTrash, tableNameOf, TRASH_KINDS } from '../../src/trash/trashList.ts';

const tableId = newId('table');
const otherTable = newId('table');
const item = (id: string, kind: TrashItem['kind'], name: string, table: Id<'table'>, deletedAt: string): TrashItem =>
  ({ id, kind, name, tableId: table, deletedAt });
const items: TrashItem[] = [
  item('tbl1', 'table', 'Invoices', tableId, '2026-12-20T10:00:00.000Z'),
  item('fld1', 'field', 'Amount', tableId, '2026-12-22T10:00:00.000Z'),
  item('viw1', 'view', 'By month', otherTable, '2026-12-21T10:00:00.000Z'),
  item('rec1', 'record', '', otherTable, '2026-12-23T10:00:00.000Z'),
];
const names = new Map<string, string>([[tableId, 'Invoices'], [otherTable, 'People']]);

describe('trash list', () => {
  it('puts newest first', () => {
    expect(filterTrash(items, 'all', '', (one) => tableNameOf(one, names)).map((one) => one.id)).toEqual([
      'rec1', 'fld1', 'viw1', 'tbl1',
    ]);
  });

  it('can show each kind on its own', () => {
    // TypeScript complains here about a kind that is missing.
    const all: Record<TrashItem['kind'], true> = { table: true, field: true, view: true, record: true, automation: true, interface: true, page: true, extensionPlace: true };
    expect(TRASH_KINDS.map(({ value }) => value).toSorted()).toEqual(['all', ...Object.keys(all)].toSorted());
  });
  it('filters by kind', () => {
    expect(filterTrash(items, 'field', '', (one) => tableNameOf(one, names)).map((one) => one.id)).toEqual(['fld1']);
  });

  it('filters by part of the table name, ignoring case and spaces', () => {
    expect(filterTrash(items, 'all', '  peo ', (one) => tableNameOf(one, names)).map((one) => one.id)).toEqual([
      'rec1', 'viw1',
    ]);
    expect(filterTrash(items, 'table', 'invoice', (one) => tableNameOf(one, names)).map((one) => one.id)).toEqual(['tbl1']);
  });

  it('names the table of a deleted table and falls back when it is unknown', () => {
    expect(tableNameOf(items[0] as TrashItem, names)).toBe('Invoices');
    expect(tableNameOf(items[2] as TrashItem, new Map())).toBe('Unknown table');
  });
});
