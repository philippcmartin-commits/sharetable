import type { FieldDescription, TableDescription, ViewConfig } from '@sharetable/shared';

export type GridConfig = Extract<ViewConfig, { type: 'grid' }>;
export interface Column { field: FieldDescription; width: number; /** From the left edge of the first field. */ left: number; isPrimary: boolean }

const WIDTHS: Partial<Record<FieldDescription['type'], number>> = { checkbox: 90, rating: 120, longText: 260, attachment: 160, number: 110, percent: 110, duration: 110, autonumber: 90, count: 90 };
const PRIMARY_WIDTH = 260;
/** All fields in the order of the view, with those it doesn't know yet at the end. The field that names records always comes first. */
export function orderedFields(table: Pick<TableDescription, 'fields' | 'primaryFieldId'>, shown: GridConfig['fields']): { field: FieldDescription; hidden: boolean; width?: number | undefined }[] {
  const byId = new Map(table.fields.map((field) => [field.id, field]));
  const known = shown.flatMap(({ fieldId, hidden, width }) => {
    const field = byId.get(fieldId);
    byId.delete(fieldId);
    return field ? [{ field, hidden: hidden && fieldId !== table.primaryFieldId, width }] : [];
  });
  const all = [...known, ...[...byId.values()].map((field) => ({ field, hidden: false }))];
  return all.toSorted((a, b) => Number(b.field.id === table.primaryFieldId) - Number(a.field.id === table.primaryFieldId));
}
export function columnsOf(table: Pick<TableDescription, 'fields' | 'primaryFieldId'>, shown: GridConfig['fields']): Column[] {
  let left = 0;
  return orderedFields(table, shown).filter(({ hidden }) => !hidden).map(({ field, width: wanted }) => {
    const isPrimary = field.id === table.primaryFieldId;
    const width = wanted ?? (isPrimary ? PRIMARY_WIDTH : WIDTHS[field.type] ?? 180);
    left += width;
    return { field, width, left: left - width, isPrimary };
  });
}
/** First and last column that can be seen, both included. The frozen one is always there and doesn't count. */
export function columnsBetween(columns: readonly Column[], from: number, to: number): [number, number] {
  let first = columns[0]?.isPrimary ? 1 : 0;
  while (first < columns.length - 1 && (columns[first]?.left ?? 0) + (columns[first]?.width ?? 0) <= from) first += 1;
  let last = first;
  while (last < columns.length - 1 && (columns[last + 1]?.left ?? 0) < to) last += 1;
  return [first, last];
}

/** The settings of all fields after one of them has changed. Entries of fields that this person can't see stay as they are. */
export function changedFields(table: Pick<TableDescription, 'fields'>, shown: GridConfig['fields'], ids: readonly string[], changes: Partial<GridConfig['fields'][number]>): GridConfig['fields'] {
  return allFields(table, shown).map((one) => (ids.includes(one.fieldId) ? { ...one, ...changes } : one));
}
/** Puts a field in front of another one. null: at the end. */
export function movedFields(table: Pick<TableDescription, 'fields'>, shown: GridConfig['fields'], id: string, before: string | null): GridConfig['fields'] {
  const all = allFields(table, shown);
  const moving = all.filter(({ fieldId }) => fieldId === id);
  const rest = all.filter(({ fieldId }) => fieldId !== id);
  const at = rest.findIndex(({ fieldId }) => fieldId === before);
  return rest.toSpliced(at < 0 ? rest.length : at, 0, ...moving);
}
function allFields(table: Pick<TableDescription, 'fields'>, shown: GridConfig['fields']): GridConfig['fields'] {
  const known = new Set(shown.map(({ fieldId }) => fieldId));
  return [...shown, ...table.fields.filter(({ id }) => !known.has(id)).map(({ id }) => ({ fieldId: id, hidden: false }))];
}
