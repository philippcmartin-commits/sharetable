import { t } from '@sharetable/shared';
import type { Id, ReadCell } from '@sharetable/shared';
import { fieldIn, itemsOf, lookOf } from '../../fields/look.ts';
import type { Look } from '../../fields/look.ts';
import { NO_NAMES, cellOf, cellText, isObject, nameOfCells, tableOfCells } from './cells.ts';
import type { Base, Names } from './cells.ts';
import { filterLines } from './conditionLines.ts';

/** One line of what a step read or gave. `inside`: more, that opens. `cell`: it is drawn like in the grid, and `text` says the same. `record`: it can lead there. */
export interface Line {
  name: string; text: string | null; inside: Line[]; cell?: { value: ReadCell; look: Look }; record?: { tableId: Id<'table'>; id: Id<'record'> };
}
const MOST_LINES = 100;
const NAMES: Readonly<Record<string, string>> = {
  tableId: t('Table'), recordId: t('Record'), id: 'ID', cells: t('Fields'), fields: t('Fields'), records: t('Records'), items: t('List'), list: t('List'), url: t('Link'), created: t('New'), processed: t('Entries'),
  branch: t('Branch'), limit: t('At most'), filter: t('Conditions'), operator: t('Question'), value: t('Value'), by: t('By'), uniqueBy: t('Must be the same'), whenExists: t('If it is there'), name: t('Name'),
  viewId: t('View'), path: t('What'), direction: t('Order'), add: t('Added'),
  to: t('To|of an email'), cc: t('Copy to'), replyTo: t('Answers go to'), subject: t('Subject'), text: t('Text'), people: t('People'), leftOut: t('Not told, because they can\'t open this base'), sent: t('Sent'), count: t('How many'),
};
/** Settings that are one of a few fixed words. */
const WORDS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  direction: { asc: t('going up'), desc: t('going down') }, whenExists: { addOnly: t('only add to it'), update: t('change it'), keep: t('leave it as it is') },
};
const GONE: Readonly<Record<string, string>> = {
  tbl: t('A table that was deleted or that you can\'t see'), fld: t('A field that was deleted or that you can\'t see'), viw: t('A view that was deleted or that you can\'t see'),
};

/** Keys come from scripts too, so one can be called "constructor". */
const own = <T>(from: Readonly<Record<string, T>>, key: string): T | undefined => (Object.hasOwn(from, key) ? from[key] : undefined);
const nameOf = (key: string, base: Base): string => (key.startsWith('fld') ? fieldIn(base, key as Id<'field'>)?.name ?? t('A deleted field') : own(NAMES, key) ?? key);
const isId = (value: string, kind: string): boolean => value.startsWith(kind) && /^\w{17}$/.test(value);
/** The name of what an ID stands for. null: this is no ID that somebody could know a name for. */
function named(value: string, base: Base, names: Names): string | null {
  const known = base.tables.find(({ id }) => id === value)?.name ?? (value.startsWith('fld') ? fieldIn(base, value as Id<'field'>)?.name : undefined)
    ?? (value.startsWith('viw') ? base.tables.flatMap(({ views }) => views).find(({ id }) => id === value)?.name : undefined) ?? names.get(value);
  if (known !== undefined) return known;
  return Object.entries(GONE).find(([kind]) => isId(value, kind))?.[1] ?? null;
}
/** What stands for the whole thing when it is one of many. */
export function shortOf(value: unknown, base: Base): string | null {
  if (!isObject(value)) return null;
  if (isObject(value['cells'])) return nameOfCells(value['cells'], base);
  if (typeof value['name'] === 'string') return value['name'];
  return typeof value['filename'] === 'string' ? value['filename'] : null;
}
/** One of the things that are known by their name: a person, an option, a linked record, a file. There is no more to say about it. */
const isNamed = (value: unknown): boolean => isObject(value) && typeof value['id'] === 'string' && (typeof value['name'] === 'string' || typeof value['filename'] === 'string');
function plain(value: unknown, base: Base, names: Names): string | null {
  if (value === null || value === undefined || value === '') return t('empty');
  if (typeof value === 'boolean') return value ? t('yes') : t('no');
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string') return Array.isArray(value) && value.length === 0 ? t('nothing') : null;
  return named(value, base, names) ?? value;
}

/**
 * The settings or the result of a step, with names instead of IDs, and cells as in the grid. Texts are whole: whoever draws them decides how much
 * is shown at first. Everything stays text; nothing in it is ever drawn as HTML.
 */
export function linesOf(value: unknown, base: Base, names: Names = NO_NAMES, depth = 0): Line[] {
  if (depth > 8) return [];
  const inside = (one: unknown): Line[] => linesOf(one, base, names, depth + 1);
  const lineOf = (name: string, one: unknown): Line => {
    const text = plain(one, base, names);
    if (text !== null) return { name, text, inside: [] };
    if (isNamed(one)) return { name, text: shortOf(one, base), inside: [] };
    if (!Array.isArray(one)) return { name, text: shortOf(one, base), inside: inside(one) };
    // A few names or numbers fit into the line itself. What has cells stays, so that they can be opened.
    const shorts = one.map((item) => (isNamed(item) ? shortOf(item, base) : isObject(item) || Array.isArray(item) ? null : plain(item, base, names)));
    if (one.length <= 20 && shorts.every((short) => short !== null)) return { name, text: shorts.join(', '), inside: [] };
    return { name, text: String(one.length), inside: inside(one) };
  };
  if (Array.isArray(value)) {
    const lines = value.slice(0, MOST_LINES).map((one, index) => lineOf(String(index + 1), one));
    return value.length > MOST_LINES ? [...lines, { name: '…', text: t('and {number} more', { number: value.length - MOST_LINES }), inside: [] }] : lines;
  }
  if (!isObject(value)) return [{ name: t('Value'), text: plain(value, base, names), inside: [] }];
  if (isObject(value['cells']) && typeof value['id'] === 'string') return linesOfRecord(value, base, names, depth);
  return Object.entries(value).map(([key, one]): Line => {
    if (key.startsWith('fld')) return fieldLine(key, one, base, names) ?? lineOf(nameOf(key, base), one);
    if (key === 'recordId') return recordLine(one, value['tableId'], base, names) ?? lineOf(nameOf(key, base), one);
    if (key === 'filter' && isObject(one)) { const all = filterLines(one, base, names); if (all) return { name: t('Conditions'), text: all.length === 0 ? t('none, so every record') : null, inside: all }; }
    if (key === 'path' && Array.isArray(one)) return { name: t('What'), text: one.filter((part) => part !== 'cells').map((part) => plain(part, base, names)).join(' › '), inside: [] };
    return lineOf(nameOf(key, base), typeof one === 'string' ? own(own(WORDS, key) ?? {}, one) ?? one : one);
  });
}
/** Its name, and then what was in its fields. Its ID and its address say nothing more. */
function linesOfRecord({ id, url: _, cells, ...rest }: Record<string, unknown>, base: Base, names: Names, depth: number): Line[] {
  const table = tableOfCells(cells, base);
  const name = nameOfCells(cells, base);
  return [{ name: t('Record'), text: name, inside: [], ...(table ? { record: { tableId: table.id, id: id as Id<'record'> } } : {}) }, ...linesOf(rest, base, names, depth + 1), ...linesOf(cells, base, names, depth + 1)];
}
/** One field with its value. null: the value is nothing that a cell could have. */
function fieldLine(key: string, value: unknown, base: Base, names: Names): Line | null {
  const field = fieldIn(base, key as Id<'field'>);
  if (!field) return null;
  const isAdded = isObject(value) && 'add' in value && Object.keys(value).length === 1;
  const name = isAdded ? t('{name}, added', { name: field.name }) : field.name;
  const cell = cellOf(field, isAdded ? value['add'] : value, base, names);
  if (cell === undefined) return null;
  const look = lookOf(field, base);
  if (itemsOf(cell).length === 0 && look.as !== 'checkbox') return { name, text: t('empty'), inside: [] };
  return { name, text: look.as === 'checkbox' ? (cell === true ? t('yes') : t('no')) : cellText(cell, look), inside: [], cell: { value: cell, look } };
}
/** The record a step was about. It can come as its ID, or as what a step before gave. */
function recordLine(value: unknown, tableId: unknown, base: Base, names: Names): Line | null {
  const id = isObject(value) ? value['id'] : value;
  if (typeof id !== 'string' || !isId(id, 'rec')) return null;
  const isKnown = base.tables.some((table) => table.id === tableId);
  return { name: t('Record'), text: shortOf(value, base) ?? names.get(id) ?? t('A record'), inside: [], ...(isKnown ? { record: { tableId: tableId as Id<'table'>, id: id as Id<'record'> } } : {}) };
}
