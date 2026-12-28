import type { Id, OutputRecord, ReadCell, StoredRecord } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { Reading } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { shown } from '../query/answer.ts';
import { Eyes } from '../query/eyes.ts';
import type { RecordStore } from '../records/store.ts';

/** Records as later steps read them. Empty cells are left out. `address`: where the server is reached. */
export function outputRecords(stage: Reading, gate: Gate, address: string): (record: StoredRecord) => OutputRecord {
  const eyes = new Eyes(stage, gate);
  return (record) => {
    const cells: Record<Id<'field'>, ReadCell> = {};
    for (const field of stage.schema.tables.get(record.tableId)?.fields ?? []) {
      const cell = shown(eyes, record, field, eyes.see(record, field));
      if (cell !== null) cells[field.id] = cell;
    }
    return { id: record.id, url: `${address}/${stage.schema.id}/${record.tableId}/${record.id}`, cells };
  };
}

/** Where a record is that a step wants to change. */
export function placeOf(store: RecordStore, tableId: Id<'table'>, id: Id<'record'>): 'here' | 'trash' | 'otherTable' | 'nowhere' {
  const row = prepared(store.db, 'SELECT table_id, deleted_at FROM records WHERE id = ?').get(id);
  if (!row) return 'nowhere';
  return row['table_id'] !== tableId ? 'otherTable' : row['deleted_at'] === null ? 'here' : 'trash';
}

const NAMES = {
  table: 'SELECT name FROM tables WHERE id = ?', field: 'SELECT name FROM fields WHERE id = ?', view: 'SELECT name FROM views WHERE id = ?',
} as const;
/** Its name, also in the trash, to say what is missing. null: deleted for good. */
export const lastNameOf = (store: RecordStore, kind: keyof typeof NAMES, id: string): string | null => (prepared(store.db, NAMES[kind]).get(id)?.['name'] ?? null) as string | null;
