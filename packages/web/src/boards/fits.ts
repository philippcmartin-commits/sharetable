import type { BaseDescription, FieldDescription, Id, TableDescription } from '@sharetable/shared';
import { lookOf } from '../fields/look.ts';
import type { ListConfig } from '../table/viewConfig.ts';

type Table = Pick<TableDescription, 'fields'>;
type Base = Pick<BaseDescription, 'timeZone' | 'tables'>;
/** A record has at most one value there, so it stands in one stack. */
export const stackFields = (table: Table): FieldDescription[] => table.fields.filter((field) =>
  field.type === 'singleSelect' || field.type === 'singleUser' || (field.type === 'link' && field.options.single));
export const coverFields = (table: Table): FieldDescription[] => table.fields.filter(({ type }) => type === 'attachment');
/** A lookup can have several dates, so it is none of them. */
export const dateFields = (table: Table, base: Base): FieldDescription[] => table.fields.filter((field) => field.type !== 'lookup' && ['date', 'dateTime'].includes(lookOf(field, base).as));

/** What a view needs and doesn't have: its field is gone, out of sight, or of a kind that doesn't fit. null: it can be shown. */
export type Lack = { part: 'stack' | 'start' | 'end'; /** Not there, or there but unfitting. */ why: 'missing' | 'unfit' };
export function lackOf(config: ListConfig, table: Table, base: Base): Lack | null {
  const check = (part: Lack['part'], id: Id<'field'>, fitting: readonly FieldDescription[]): Lack | null => {
    if (!table.fields.some((field) => field.id === id)) return { part, why: 'missing' };
    return fitting.some((field) => field.id === id) ? null : { part, why: 'unfit' };
  };
  if (config.type === 'kanban') return check('stack', config.stackFieldId, stackFields(table));
  if (config.type !== 'calendar' && config.type !== 'timeline') return null;
  const dates = dateFields(table, base);
  return check('start', config.startFieldId, dates) ?? (config.endFieldId ? check('end', config.endFieldId, dates) : null);
}
