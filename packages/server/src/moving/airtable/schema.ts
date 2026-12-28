import { phrase } from '@sharetable/shared';
import type { Leftovers } from '../../data/moving/parcel/left.ts';
import { at, isLoose, listAt, textAt } from './loose.ts';

/** Tables, fields and views as Airtable describes them. `options` is read where it is needed. */
export interface FieldThere { id: string; name: string; description: string; type: string; options: unknown }
export interface ViewThere { id: string; name: string; type: string; /** null: it doesn't say. */ visibleFieldIds: readonly string[] | null }
export interface TableThere { id: string; name: string; description: string; primaryFieldId: string; fields: readonly FieldThere[]; views: readonly ViewThere[] }

/** null: this is no description of tables at all. A single part that can't be read is left out and said. */
export function tablesIn(answer: unknown, left: Leftovers): TableThere[] | null {
  if (!Array.isArray(at(answer, 'tables'))) return null;
  return listAt(answer, 'tables').flatMap((table) => {
    const [id, name] = [textAt(table, 'id'), textAt(table, 'name')];
    if (id === undefined || name === undefined) { left.add({ where: name ?? phrase('A table', {}), what: 'other', how: 'missing', why: phrase('The description of this table can’t be read'), original: table }); return []; }
    const lost = (what: 'field' | 'view') => (one: unknown): never[] => {
      left.add({ where: `${name} / ${textAt(one, 'name') ?? '?'}`, what, how: 'missing', why: what === 'field' ? phrase('The description of this field can’t be read') : phrase('The description of this view can’t be read'), original: one });
      return [];
    };
    return [{
      id, name, description: textAt(table, 'description') ?? '', primaryFieldId: textAt(table, 'primaryFieldId') ?? '',
      fields: listAt(table, 'fields').flatMap((one) => fieldIn(one) ?? lost('field')(one)), views: listAt(table, 'views').flatMap((one) => viewIn(one) ?? lost('view')(one)),
    }];
  });
}
/** How much the answer names, also of what can't be read. */
export function countedIn(answer: unknown): { tables: number; fields: number; views: number } {
  const tables = listAt(answer, 'tables');
  const sum = (key: string): number => tables.reduce((all: number, table) => all + listAt(table, key).length, 0);
  return { tables: tables.length, fields: sum('fields'), views: sum('views') };
}
function fieldIn(one: unknown): FieldThere | null {
  const [id, name, type] = [textAt(one, 'id'), textAt(one, 'name'), textAt(one, 'type')];
  if (id === undefined || name === undefined || type === undefined) return null;
  const options = at(one, 'options');
  return { id, name, type, description: textAt(one, 'description') ?? '', options: isLoose(options) ? options : {} };
}
function viewIn(one: unknown): ViewThere | null {
  const [id, name, type] = [textAt(one, 'id'), textAt(one, 'name'), textAt(one, 'type')];
  if (id === undefined || name === undefined || type === undefined) return null;
  const visible = at(one, 'visibleFieldIds');
  return { id, name, type, visibleFieldIds: Array.isArray(visible) ? visible.filter((id): id is string => typeof id === 'string') : null };
}
