import { NAMED_BY_TEXT, nextOptionColor, t } from '@sharetable/shared';
import type { FieldDescription, ReadSelect, TableDescription } from '@sharetable/shared';
import { isBehindPage } from '../api/door.ts';
import type { Home } from '../state/homes.ts';
import { takesOptions, whyFixed, whyNoNew } from '../syncs/signs.ts';

/** An option or a linked record that only has a name so far. The server makes it together with the change of the cell. */
interface NewItem { name: string }
export const isNew = (value: unknown): value is NewItem => typeof value === 'object' && value !== null && 'name' in value && !('id' in value);
export const namesOfNew = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).filter(isNew).map(({ name }) => name);

const MARK = 'new ';
/** In place of an ID while it has none, in a list and in a cell. */
export const idOfNew = (name: string): string => `${MARK}${name}`;
/** The option as it will look, until the server has made it. `count`: how many the field has by then. */
export const guessedOption = (name: string, count: number): ReadSelect => ({ id: idOfNew(name) as ReadSelect['id'], name, color: nextOptionColor(count) });
export const nameOfNew = (id: string): string | null => (id.startsWith(MARK) ? id.slice(MARK.length) : null);

/** Whether this person may give the field another option. Behind a page nobody can: there it stays with the table. */
export const mayAddOption = ({ table }: Home, field: FieldDescription): boolean =>
  table.permissions.includes('schema.manage') && (!table.sync?.fields.some(({ fieldId }) => fieldId === field.id) || takesOptions(table, field.id));
/** Whether they may make a record of the linked table from its name. Behind a page the server says so together with the choices. */
export function mayAddLinked(home: Home, field: FieldDescription): boolean {
  const { table, first } = linkedTable(home, field);
  return !!table && table.permissions.includes('record.create') && first?.access === 'editable' && NAMED_BY_TEXT.has(first.type);
}
/** Said to somebody who looks for a record that isn't there, if the linked table is a copy that takes no new ones. */
export function whyNoLinked(home: Home, field: FieldDescription): string | undefined {
  const { table, first } = linkedTable(home, field);
  if (!table || !(whyNoNew(table) ?? (first && whyFixed(table, first.id)))) return undefined;
  return t('A new record in "{table}" can only be made in the other base that it comes from.', { table: table.name });
}
function linkedTable({ base }: Home, field: FieldDescription): { table?: TableDescription | undefined; first?: FieldDescription | undefined } {
  const table = field.type === 'link' && !isBehindPage(base.id) ? base.tables.find(({ id }) => id === field.options.tableId) : undefined;
  return { table, first: table?.fields.find(({ id }) => id === table.primaryFieldId) };
}
