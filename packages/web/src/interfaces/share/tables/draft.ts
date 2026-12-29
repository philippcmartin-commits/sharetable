import type { BaseDescription, BodyInput, Id, TableDescription, ViewDescription } from '@toastable/shared';
import type { LinkRights } from '../links/RightsChoice.tsx';

/** What of one table goes out. `fields`: in the order in which people with the link see them. */
export interface TableDraft { tableId: Id<'table'>; isChosen: boolean; /** null: all records. */ viewId: Id<'view'> | null; fields: readonly Id<'field'>[] }
type Field = TableDescription['fields'][number];

/** Buttons do nothing for somebody without an account. */
export const fieldsOf = (table: TableDescription): Field[] => table.fields.filter(({ type }) => type !== 'button');
/** Views that somebody without an account can get. A form has links of its own. */
export const viewsOf = (table: TableDescription): ViewDescription[] => table.views.filter(({ state, config }) => state === 'complete' && config !== null && config.type !== 'form');

/** As the view shows them, or all. Those that a rule hides from somebody are never suggested, but can be ticked. */
function suggested(table: TableDescription, viewId: Id<'view'> | null, ruled: readonly Id<'field'>[]): Id<'field'>[] {
  const known = fieldsOf(table).map(({ id }) => id);
  const config = viewsOf(table).find(({ id }) => id === viewId)?.config;
  const inView = config && config.type !== 'form' ? config.fields : [];
  const hidden = new Set(inView.filter((one) => one.hidden).map(({ fieldId }) => fieldId));
  const placed = inView.map(({ fieldId }) => fieldId).filter((id) => known.includes(id));
  return [...placed, ...known.filter((id) => !placed.includes(id))].filter((id) => !hidden.has(id) && !ruled.includes(id));
}
/** `only`: one table, which is chosen then. Otherwise all that this person can read. */
export const beginWith = (base: BaseDescription, only: Id<'table'> | null, ruled: readonly Id<'field'>[]): TableDraft[] =>
  base.tables.filter(({ id, permissions }) => (only === null ? permissions.includes('record.read') : id === only)).map((table) => ({ tableId: table.id, isChosen: true, viewId: null, fields: suggested(table, null, ruled) }));
export const withView = (draft: TableDraft, table: TableDescription, viewId: Id<'view'> | null, ruled: readonly Id<'field'>[]): TableDraft => ({ ...draft, viewId, fields: suggested(table, viewId, ruled) });
/** One that is ticked stands before the first that comes after it in the table. */
export function withField(draft: TableDraft, table: TableDescription, fieldId: Id<'field'>, isIn: boolean): TableDraft {
  if (!isIn) return { ...draft, fields: draft.fields.filter((id) => id !== fieldId) };
  const order = fieldsOf(table).map(({ id }) => id);
  const next = draft.fields.findIndex((id) => order.indexOf(id) > order.indexOf(fieldId));
  return { ...draft, fields: draft.fields.toSpliced(next < 0 ? draft.fields.length : next, 0, fieldId) };
}

type Body = BodyInput<'previewTableLink'>;
/** null: something is missing. */
export function bodyOf(name: string, drafts: readonly TableDraft[], { mayChange, mayCreate = false, mayDelete }: LinkRights): Body | null {
  const tables = drafts.filter(({ isChosen }) => isChosen).map(({ tableId, viewId, fields }) => ({ tableId, viewId, fieldIds: [...fields] }));
  if (name.trim() === '' || tables.length === 0 || tables.some(({ fieldIds }) => fieldIds.length === 0)) return null;
  return { name: name.trim(), tables, mayChange, mayCreate, mayDelete };
}
