import { NAMING_TYPES } from '@sharetable/shared';
import type { Field, Id, StoredRecord } from '@sharetable/shared';
import { cellOf } from '../cells/context.ts';
import type { CellContext } from '../cells/context.ts';
import { cellText } from '../cells/text.ts';
import type { Reading } from './stage.ts';
import { prepared } from './statements.ts';

/** Names of records, people and files as they are inside the transaction. People and files are looked up once. */
export function contextOf(stage: Pick<Reading, 'db' | 'schema' | 'find' | 'context'>): CellContext {
  const users = new Map<string, { name: string } | undefined>();
  const files = new Map<string, { filename: string; mediaType: string; size: number } | undefined>();
  return {
    timeZone: stage.schema.timeZone,
    field: (id) => stage.schema.fields.get(id),
    linkName(id) {
      const record = stage.find(id);
      return record ? nameOf(stage, record) : '';
    },
    user(id) {
      if (!users.has(id)) {
        const row = prepared(stage.db, 'SELECT name FROM users WHERE id = ?').get(id);
        users.set(id, row && { name: String(row['name']) });
      }
      return users.get(id);
    },
    file(id) {
      if (!files.has(id)) {
        const row = prepared(stage.db, 'SELECT filename, media_type, size FROM attachments WHERE id = ?').get(id);
        files.set(id, row && { filename: String(row['filename']), mediaType: String(row['media_type']), size: Number(row['size']) });
      }
      return files.get(id);
    },
  };
}

/** The name of a record is its primary field as text. */
export function nameOf(stage: Pick<Reading, 'schema' | 'context'>, record: StoredRecord): string {
  const primary = primaryOf(stage, record.tableId);
  return primary ? cellText(primary, cellOf(record, primary), stage.context) : '';
}
/** Only a type that can name records, so finding out a name never leads to the name of another record. */
export function primaryOf(stage: Pick<Reading, 'schema'>, tableId: Id<'table'>): Field | undefined {
  const id = stage.schema.tables.get(tableId)?.primaryFieldId;
  const field = id ? stage.schema.fields.get(id) : undefined;
  return field && NAMING_TYPES.has(field.type) ? field : undefined;
}
