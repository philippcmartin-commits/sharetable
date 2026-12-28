import { t } from '@sharetable/shared';
import type { BaseDescription, FieldDescription, Id, ReadCell, TableDescription } from '@sharetable/shared';
import { textOf } from '../../fields/format.ts';
import { fieldIn, itemsOf, lookOf } from '../../fields/look.ts';
import type { Look } from '../../fields/look.ts';
import { sourceOf } from '../../filter/conditions.ts';

export type Base = Pick<BaseDescription, 'tables' | 'timeZone'>;
/** Names for IDs that stand alone, for example of a person. Found in the run itself, see `namesIn`. */
export type Names = ReadonlyMap<string, string>;
export const NO_NAMES: Names = new Map();

export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** Lists in lists. No cell has more, but a script can give anything. */
const DEEPEST = 10;
/** A file of this server. Any other address could tell somebody that the history was read. */
const isOwnFile = (url: unknown): boolean => typeof url === 'string' && url.startsWith('/api/v1/bases/');

/**
 * A value of a step as the cell of this field, so it looks like in the grid. undefined: it isn't one, for example a text that was written into
 * a field for yes or no. Steps can pass on anything, so nothing is believed here that a cell would be sure to have.
 */
export function cellOf(field: FieldDescription, value: unknown, base: Base, names: Names = NO_NAMES): ReadCell | undefined {
  const source = sourceOf(field, base);
  const { as } = lookOf(field, base);
  const options = source.type === 'singleSelect' || source.type === 'multiSelect' ? source.options.options : [];
  const one = (entry: unknown, depth: number): unknown => {
    if (isObject(entry)) {
      if ('linkedRecordId' in entry && 'value' in entry) return all(entry['value'], depth + 1);
      if (typeof entry['error'] === 'string' && typeof entry['message'] === 'string') return entry;
      if (typeof entry['filename'] === 'string') return isOwnFile(entry['url']) ? entry : entry['filename'];
      return typeof entry['id'] === 'string' && typeof entry['name'] === 'string' && !('cells' in entry) ? entry : undefined;
    }
    if (as === 'checkbox') return typeof entry === 'boolean' ? entry : undefined;
    if (as === 'rating') return typeof entry === 'number' ? entry : undefined;
    if (typeof entry !== 'string') return typeof entry === 'number' || typeof entry === 'boolean' ? entry : undefined;
    const option = options.find(({ id, name }) => id === entry || name === entry);
    if (option) return option;
    const name = names.get(entry);
    if (name !== undefined && (as === 'user' || as === 'record')) return { id: entry, name };
    // An ID says nothing to anybody. The lines around it say more.
    return as === 'record' && /^rec\w{14}$/.test(entry) ? undefined : entry;
  };
  const all = (many: unknown, depth: number): unknown => {
    if (depth > DEEPEST) return undefined;
    if (!Array.isArray(many)) return many === null || many === undefined ? null : one(many, depth);
    const found = many.filter((entry) => entry !== null).map((entry) => all(entry, depth + 1));
    return found.includes(undefined) ? undefined : found.flat();
  };
  return all(value, 0) as ReadCell | undefined;
}
export const cellText = (cell: ReadCell, look: Look): string => itemsOf(cell).map((item) => textOf(item, look)).join(', ');

/** The table of a record that a step gave, known by its fields. null: it has no cells, or the person can't see the table. */
export function tableOfCells(cells: unknown, base: Base): TableDescription | null {
  const field = isObject(cells) ? Object.keys(cells).map((id) => fieldIn(base, id as Id<'field'>)).find((one) => one !== null) : undefined;
  return base.tables.find(({ id }) => id === field?.tableId) ?? null;
}
/** The name of a record as it was then. Empty cells are left out by the server. */
export function nameOfCells(cells: unknown, base: Base): string {
  const table = tableOfCells(cells, base);
  const field = table?.fields.find(({ id }) => id === table.primaryFieldId);
  const cell = field && isObject(cells) ? cellOf(field, cells[field.id], base) : undefined;
  return (field && cell !== undefined ? cellText(cell, lookOf(field, base)) : '') || (table ? t('Unnamed record') : t('A record'));
}

const MOST_NAMES = 5000;
/** All names that stand beside an ID somewhere in these values: people, records, options. */
export function namesIn(values: readonly unknown[], base: Base): Names {
  const found = new Map<string, string>();
  const look = (value: unknown, depth: number): void => {
    if (typeof value !== 'object' || value === null || depth > 10 || found.size > MOST_NAMES) return;
    if (isObject(value) && typeof value['id'] === 'string') {
      if (typeof value['name'] === 'string') found.set(value['id'], value['name']);
      else if (isObject(value['cells'])) found.set(value['id'], nameOfCells(value['cells'], base));
    }
    for (const inside of Object.values(value)) look(inside, depth + 1);
  };
  for (const value of values) look(value, 0);
  return found;
}
