import { AppError } from '@sharetable/shared';
import type { Field, Id, TableAccess } from '@sharetable/shared';
import type { TableSchema } from '../memory/schema.ts';
import { unknownField } from '../records/values.ts';
import type { Path, SentFields } from '../records/values.ts';

/** A field by its ID or exact name. `path` is its place in the request. */
export type FindField = (key: string, path: Path) => Field;

/** Hidden fields are not known here at all. So they answer like missing ones, and a name shared with one is not "ambiguous". */
export function fieldFinder(table: TableSchema, access: TableAccess): FindField {
  const byKey = new Map<string, Field | null>();
  const readable = readableFields(table, access);
  for (const field of readable) byKey.set(field.name, byKey.has(field.name) ? null : field);
  // An ID always means that field, also if another one is called like it.
  for (const field of readable) byKey.set(field.id, field);
  return (key, path) => {
    const field = byKey.get(key);
    if (field === null) throw new AppError('invalidRequest', 'Several fields have this name. Use the ID.', { path });
    return field ?? refuse(path);
  };
}
const refuse = (path: Path): never => { throw unknownField(path); };
export const readableFields = (table: TableSchema, access: TableAccess): Field[] => table.fields.filter((field) => (access.fields.get(field.id) ?? 'hidden') !== 'hidden');

/** Sent cells with IDs as keys. */
export function withFieldIds(find: FindField, sent: Readonly<Record<string, unknown>>, path: Path): SentFields {
  const cells = new Map<Id<'field'>, unknown>();
  for (const [key, value] of Object.entries(sent)) {
    const { id } = find(key, [...path, key]);
    if (cells.has(id)) throw new AppError('invalidRequest', 'This field is in the request twice', { path: [...path, key] });
    cells.set(id, value);
  }
  return Object.fromEntries(cells);
}
/** Runs a write. If it refuses a field, the error names it as the request did. */
export function namingAsSent<T>(find: FindField, records: readonly { fields: Readonly<Record<string, unknown>> }[], work: () => T): T {
  try { return work(); } catch (error) {
    if (!(error instanceof AppError) || error.path?.[0] !== 'records' || error.path[2] !== 'fields' || error.path.length < 4) throw error;
    const [, index, , id, ...rest] = error.path;
    const sent = records[Number(index)]?.fields ?? {};
    // Named as sent already, for example because there is no such field.
    if (Object.hasOwn(sent, String(id))) throw error;
    const key = Object.keys(sent).find((one) => find(one, []).id === id);
    throw key === undefined ? error : new AppError(error.code, error.said, { path: ['records', Number(index), 'fields', key, ...rest] });
  }
}
