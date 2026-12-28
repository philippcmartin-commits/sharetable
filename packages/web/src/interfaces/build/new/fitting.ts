import type { BaseDescription, FieldDescription, TableDescription } from '@sharetable/shared';
import { summariesOf } from '@sharetable/shared';
import type { DashboardItem } from '@sharetable/shared';
import { isNumeric, lookOf } from '../../../fields/look.ts';

type Table = Pick<TableDescription, 'fields'>;
type Base = Pick<BaseDescription, 'timeZone' | 'tables'>;
export type How = Extract<DashboardItem, { kind: 'number' }>['measure']['how'];

/** The server judges the same in `data/pages/fits.ts`. */
const NO_GROUPS: readonly string[] = ['file', 'button', 'longText'];
export const isDate = (field: FieldDescription, base: Base): boolean => ['date', 'dateTime'].includes(lookOf(field, base).as);
/** Whose values can be the names of groups. */
export const groupFields = (table: Table, base: Base): FieldDescription[] => table.fields.filter((field) => !NO_GROUPS.includes(lookOf(field, base).as));
export const dateGroupFields = (table: Table, base: Base): FieldDescription[] => table.fields.filter((field) => isDate(field, base));
const shapeOf = (field: FieldDescription, base: Base): Parameters<typeof summariesOf>[0] => {
  const look = lookOf(field, base);
  if (isNumeric(look) || look.as === 'rating') return 'number';
  return isDate(field, base) ? 'date' : 'other';
};
/** Fields that can be measured like that. A chart has an axis with numbers, so it can't measure dates. */
export function measureFields(table: Table, base: Base, how: How, isChart: boolean): FieldDescription[] {
  if (how === 'count') return [];
  return table.fields.filter((field) => summariesOf(shapeOf(field, base)).includes(how) && !(isChart && isDate(field, base)));
}
/** What is worth adding up, the most likely first: money, then other amounts. A number that only counts the records isn't. */
export function sumFields(table: Table, base: Base): FieldDescription[] {
  const all = table.fields.filter((field) => ['currency', 'number', 'duration'].includes(lookOf(field, base).as) && field.type !== 'autonumber' && field.type !== 'lookup');
  const rank = (field: FieldDescription): number => (field.type === 'currency' ? 0 : field.type === 'number' || field.type === 'duration' ? 1 : 2);
  return all.toSorted((a, b) => rank(a) - rank(b));
}
