import { t } from '@sharetable/shared';
import type { BaseDescription, FieldDescription, ReadAttachment, ReadCell, TableDescription } from '@sharetable/shared';
import { textOf } from '../../fields/format.ts';
import { itemsOf, lookOf } from '../../fields/look.ts';
import type { Look } from '../../fields/look.ts';
import { columnsOf } from '../../grid/columns.ts';
import type { GridConfig } from '../../grid/columns.ts';
import type { ListConfig } from '../../table/viewConfig.ts';

export interface CardField { field: FieldDescription; look: Look }
type Fields = Readonly<Record<string, unknown>>;
const itemsIn = (fields: Fields, id: string) => itemsOf(fields[id] as ReadCell | undefined);

/** The visible fields of the view in their order, without the name and without what the board shows in another way. */
export const cardFields = (table: TableDescription, base: BaseDescription, config: ListConfig, without: readonly (string | null)[] = []): CardField[] =>
  columnsOf(table, config.fields).filter(({ field, isPrimary }) => !isPrimary && !without.includes(field.id)).map(({ field }) => ({ field, look: lookOf(field, base) }));
/** The settings with only the first of the visible fields left, so that a card doesn't get too long. `without`: what the board shows in another way. It isn't counted. */
export const firstFields = (table: Pick<TableDescription, 'fields' | 'primaryFieldId'>, shown: GridConfig['fields'], most: number,
  without: readonly (string | null)[] = []): GridConfig['fields'] => {
  const first = columnsOf(table, shown).filter(({ field, isPrimary }) => !isPrimary && !without.includes(field.id)).slice(0, most).map(({ field }) => field.id);
  const rest = table.fields.filter(({ id }) => !first.includes(id));
  return [...first.map((fieldId) => ({ fieldId, hidden: false })), ...rest.map(({ id }) => ({ fieldId: id, hidden: id !== table.primaryFieldId && !without.includes(id) }))];
};
/** Those that have something in them. */
export const filled = (all: readonly CardField[], fields: Fields): CardField[] => all.filter(({ field }) => itemsIn(fields, field.id).length > 0);

/** Makes the name of a record out of the field that names the records. */
export function namerOf(table: Pick<TableDescription, 'fields' | 'primaryFieldId'>, base: BaseDescription): (fields: Fields) => string {
  const primary = table.fields.find(({ id }) => id === table.primaryFieldId);
  const look = primary && lookOf(primary, base);
  return (fields) => (primary && look ? itemsIn(fields, primary.id).map((item) => textOf(item, look)).join(', ') : '') || t('Unnamed record');
}
/** Files that every browser can show. SVG isn't among them, because it can contain scripts. */
const PICTURES: ReadonlySet<string> = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);
export function coverOf(coverFieldId: string | null, fields: Fields): ReadAttachment | null {
  const files = coverFieldId === null ? [] : itemsIn(fields, coverFieldId);
  return files.find((file): file is ReadAttachment => typeof file === 'object' && 'filename' in file && PICTURES.has(file.type)) ?? null;
}
