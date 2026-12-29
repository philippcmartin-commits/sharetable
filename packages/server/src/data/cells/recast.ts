import { AppError, isTime, phrase, READ_ONLY_TYPES, workedAs, zoneOf } from '@toastable/shared';
import type { Field, Id, Said, StoredCell } from '@toastable/shared';
import { dayOf, startOfDay } from '../../time/zones.ts';
import { behaviourOf, isCellError, isEmptyCell, itemsOf, shownField } from './context.ts';
import type { CellContext } from './context.ts';
import { NOBODY, convertToCell, splitList } from './convert.ts';
import type { TextLookups } from './convert.ts';
import { fullText, inCell } from './fullText.ts';
import { cellText } from './text.ts';

/** `problem`: something of the old value is lost. `newOptions`: names the select field doesn't have yet; add them and convert again. */
interface Recast { cell: StoredCell; problem?: Said; newOptions?: string[] }
type Item = string | number | boolean;
const SAME = new Set(['number', 'checkbox', 'date', 'dateTime']);
const ONE_ONLY = phrase('This field takes one value, so only the first one is kept');
const ONE_LINE = phrase('This field takes one line, so the line breaks are removed');
const NO_TIME = phrase('This field takes a day, so the time is removed');

/** For changing the type of a field: the old cell as a value of the new type. Never throws for a value that doesn't fit. */
export function recast(old: Field, to: Field, cell: StoredCell, context: CellContext, find: TextLookups): Recast {
  const from = workedAs(old);
  if (isEmptyCell(cell)) return { cell: null };
  if (READ_ONLY_TYPES.has(to.type)) return READ_ONLY_TYPES.has(from.type) ? { cell: null } : { cell: null, problem: phrase('The server fills this field, so the old value is removed') };
  if (isCellError(cell)) return { cell: null, problem: phrase('The formula had an error here') };
  const items = itemsOf(from, cell);
  try {
    if (['text', 'longText', 'url', 'email', 'phone'].includes(to.type)) {
      const text = fullText(from, cell, context);
      const line = to.type === 'longText' ? text : inOneLine(text);
      return { ...(line === text ? {} : { problem: ONE_LINE }), ...fitted(to, line, context, find) };
    }
    // A text may hold several names with commas. Everything else is already split.
    const free = behaviourOf(from, context) === 'text' && from.type !== 'lookup';
    if (to.type === 'link') return linkTo(to, free ? namesIn(to, String(items[0] ?? ''), find) : items.map((item) => cellText(from, asCell(from, item), context)), find);
    if (free) {
      const found = fitted(to, items[0] ?? null, context, find);
      // An ID in a text says nothing yet about whether that person exists or may be known here.
      const isUnknown = (to.type === 'singleUser' || to.type === 'multiUser') && [found.cell ?? []].flat().some((id) => find.user(String(id)) === null);
      return isUnknown ? { cell: null, problem: NOBODY } : found;
    }
    const values = items.map((item) => valueFor(from, to, item, context));
    if (to.type === 'multiSelect' || to.type === 'multiUser') return fitted(to, values, context, find);
    const result = fitted(to, values[0] ?? null, context, find);
    const problem = values.length > 1 ? ONE_ONLY : losesTime(from, to, items[0] ?? '', context) ? NO_TIME : undefined;
    return problem ? { problem, ...result } : result;
  } catch (error) {
    if (error instanceof AppError) return { cell: null, problem: error.said };
    throw error;
  }
}

const inOneLine = (text: string): string => (text.includes('\n') ? text.split('\n').map((line) => line.trim()).filter((line) => line !== '').join(' ') : text);

function fitted(to: Field, value: unknown, context: CellContext, find: TextLookups): Recast {
  const converted = convertToCell(to, value, context, find);
  return 'cell' in converted ? converted : { cell: null, newOptions: converted.newOptions };
}
const asCell = (from: Field, item: Item): StoredCell => (from.type === 'lookup' ? [{ recordId: '' as Id<'record'>, value: item }] as StoredCell : inCell(from, item));
function losesTime(from: Field, to: Field, item: Item, context: CellContext): boolean {
  const shown = shownField(from, context);
  if (!shown || !isTime(shown) || to.type !== 'date') return false;
  const [at, zone] = [Date.parse(String(item)), zoneOf(shown, context)];
  return startOfDay(dayOf(at, zone), zone) !== at;
}

function valueFor(from: Field, to: Field, item: Item, context: CellContext): Item {
  const [before, after] = [behaviourOf(from, context), behaviourOf(to, context)];
  if ((before === after && (SAME.has(before) || before === 'user')) || (before === 'number' && after === 'checkbox')) return item;
  if (before === 'checkbox' && after === 'number') return item ? 1 : 0;
  if (before === 'date' && to.type === 'dateTime') return new Date(startOfDay(String(item), zoneOf(to, context))).toISOString();
  if (before === 'dateTime' && after === 'date') return dayOf(Date.parse(String(item)), zoneOf(shownField(from, context) ?? from, context));
  // An option that keeps its ID also keeps its cells when it got another name in the same step.
  if (before === 'option' && (to.type === 'singleSelect' || to.type === 'multiSelect') && to.options.options.some((option) => option.id === item)) return item;
  return fullText(from, asCell(from, item), context);
}

type LinkField = Extract<Field, { type: 'link' }>;
const namesIn = (to: LinkField, text: string, find: TextLookups): string[] => (find.record(to.options.tableId, text) ? [text] : splitList(text));
/** Keeps the links it can make, so that one unknown name doesn't cost the others. */
function linkTo(to: LinkField, names: readonly string[], find: TextLookups): Recast {
  const found = names.map((name) => find.record(to.options.tableId, name));
  const ids = [...new Set(found.filter((id): id is Id<'record'> => id !== null))];
  const kept = to.options.single ? ids.slice(0, 1) : ids;
  const problem = found.includes(null) ? phrase('No single record has this name') : kept.length < ids.length ? ONE_ONLY : undefined;
  return { cell: kept.length > 0 ? kept : null, ...(problem ? { problem } : {}) };
}
