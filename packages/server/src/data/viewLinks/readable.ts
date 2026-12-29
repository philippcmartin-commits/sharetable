import { fieldsInFilter, fieldsInShowing, sourcesIn } from '@toastable/shared';
import type { Id, PageConfig } from '@toastable/shared';
import type { BaseSchema } from '../memory/schema.ts';
import { drawnOn } from './fingerprint.ts';

interface Place {
  item: number | null; tableId: Id<'table'>;
  /** Fields whose values somebody can read there: those that are shown, and those that a number or a chart is made of. */ fieldIds: Id<'field'>[];
  /** The page only sorts, filters or hides fields by them. */ usedIds: Id<'field'>[]; /** Those of them, and of the others, that decide about the order. */ sortIds: Id<'field'>[];
}
/** Per place of a page. */
export function readIn(page: PageConfig): Place[] {
  return sourcesIn(page).map(({ item, source: { tableId, fields, sort, filter } }) => {
    const one = page.type === 'dashboard' && item !== null ? page.items[item] : undefined;
    const measured = one?.kind === 'number' ? [one.measure.fieldId] : one?.kind === 'chart' ? [one.measure.fieldId, one.groupBy, one.splitBy] : [];
    const fieldIds = new Set([...fields.filter(({ shown }) => shown).map(({ fieldId }) => fieldId), ...measured.filter((id) => id !== null)]);
    const sortIds = sort.map(({ fieldId }) => fieldId);
    const used = new Set([...sortIds, ...(filter ? fieldsInFilter(filter) : []), ...fieldsInShowing(fields)]);
    return { item, tableId, fieldIds: [...fieldIds], usedIds: [...used].filter((id) => !fieldIds.has(id)), sortIds };
  });
}
/** Tables whose records are named by a link, or give their values through a lookup, to the end of the way: a lookup can show a link or another lookup. */
export function namedBy(schema: BaseSchema, id: Id<'field'>): Id<'table'>[] {
  const type = schema.fields.get(id)?.type;
  return type === 'link' || type === 'lookup' ? [...drawnOn(schema, [id]).tables] : [];
}
/** Tables from whose records something behind this field is worked out: a sum or a count, also when a lookup or a formula hands it on. */
export function workedOutFrom(schema: BaseSchema, id: Id<'field'>): Id<'table'>[] {
  const working = [...drawnOn(schema, [id]).fields].filter((one) => !['link', 'lookup'].includes(schema.fields.get(one)?.type ?? 'link'));
  return [...new Set(working.flatMap((one) => [...drawnOn(schema, [one]).tables]))];
}
/** The table of a place, and all that something can be read of there, be it by a sum or by the order of the records. A filter for one client gives nothing away that the maker doesn't know. */
export const tablesOf = (schema: BaseSchema, { tableId, fieldIds, sortIds }: Place): Id<'table'>[] => [tableId, ...drawnOn(schema, [...fieldIds, ...sortIds]).tables];
export const tablesBehind = (schema: BaseSchema, pages: readonly PageConfig[]): Id<'table'>[] => [...new Set(pages.flatMap(readIn).flatMap((place) => tablesOf(schema, place)))];
