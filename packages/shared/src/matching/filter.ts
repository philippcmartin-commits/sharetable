import type { StoredCell, StoredRecord } from '../model/cells.ts';
import type { DateOperand, DateRange } from '../model/dates.ts';
import type { Field } from '../model/fields.ts';
import { isGroup } from '../model/filterGroups.ts';
import type { Condition, FilterGroup } from '../model/filters.ts';
import type { Id } from '../model/ids.ts';
import { isActorOperand } from '../model/operators.ts';
import type { Operator } from '../model/operators.ts';
import { isLeftOver } from './belongs.ts';
import { behaviourOf, cellOf, isCellError, isEmptyCell, itemsOf, shownField } from './cells.ts';
import type { CellContext } from './cells.ts';
import { cellText } from './cellText.ts';
import { dayOfOperand, daysOfRange, placeIn } from './dates.ts';

export interface FilterContext extends CellContext {
  /** null: nobody, so conditions about the current user match nothing. */ userId: Id<'user'> | null;
  usersInMyGroups: ReadonlySet<Id<'user'>>;
  nowMs: number;
  /** The filter decides what somebody may see, so "is not" with a value that the field can't have any more lets nothing through. */ guards?: boolean;
  /** What the person sees of a cell: links and lookups without hidden records. Left out: the full value, for access rules and automations. */
  see?: (record: StoredRecord, field: Field) => StoredCell;
}
export type Matcher = (record: StoredRecord) => boolean;
type Item = string | number | boolean;

const never: Matcher = () => false;
/** The positive form of each negative condition. "is not" means: no item is. So a blank cell matches the negative one. */
const NEGATIVE: Partial<Record<Operator, Operator>> = { isNot: 'is', doesNotContain: 'contains', isNoneOf: 'isAnyOf', hasNoneOf: 'hasAnyOf' };
/** The one place that decides whether a record matches: views, access rules, "find records", triggers and lookups all come here. */
export function compileFilter(filter: FilterGroup, context: FilterContext): Matcher {
  const parts = filter.items.map((item) => (isGroup(item) ? compileFilter(item, context) : compileCondition(item, context)));
  return filter.match === 'all' ? (record) => parts.every((part) => part(record)) : (record) => parts.length === 0 || parts.some((part) => part(record));
}

function compileCondition(condition: Condition, context: FilterContext): Matcher {
  const field = context.field(condition.fieldId);
  // A deleted field, or a lookup whose target is gone: matches nothing, also for negative conditions. A rule never becomes wider.
  if (!field || !shownField(field, context)) return never;
  const cell = (record: StoredRecord): StoredCell => (context.see ? context.see(record, field) : cellOf(record, field));
  if (condition.operator === 'isEmpty') return (record) => isEmptyCell(cell(record));
  if (condition.operator === 'isNotEmpty') return (record) => !isEmptyCell(cell(record));
  const positive = NEGATIVE[condition.operator];
  if (positive && context.guards && isLeftOver(field, condition.operator, condition.value, context)) return never;
  const test = compileTest(field, positive ?? condition.operator, condition.value, context);
  if (!test) return never;
  return (record) => { const value = cell(record); return !isCellError(value) && test(value) !== (positive !== undefined); };
}

/** Many conditions in a row often look at the same long text. */
let last = { text: '', lower: '' };
function lowerCase(text: string): string {
  if (text !== last.text) last = { text, lower: text.toLowerCase() };
  return last.lower;
}

/** null: this condition can't be decided, so nothing matches. */
function compileTest(field: Field, operator: Operator, operand: unknown, context: FilterContext): ((cell: StoredCell) => boolean) | null {
  const behaviour = behaviourOf(field, context);
  const some = (test: (item: Item) => boolean) => (cell: StoredCell) => itemsOf(field, cell).some(test);
  const wanted = wantedItems(operand, context);
  switch (operator) {
    case 'contains': {
      if (typeof operand !== 'string') return null;
      const needle = operand.toLowerCase();
      return (cell) => lowerCase(cellText(field, cell, context)).includes(needle);
    }
    case 'fileNameContains': case 'fileTypeIs': {
      if (typeof operand !== 'string') return null;
      const needle = operand.toLowerCase();
      return some((id) => {
        const file = context.file(String(id) as Id<'attachment'>);
        if (!file) return false;
        if (operator === 'fileNameContains') return file.filename.toLowerCase().includes(needle);
        return file.mediaType.toLowerCase() === needle || file.mediaType.toLowerCase().startsWith(`${needle}/`);
      });
    }
    case 'isAnyOf': case 'hasAnyOf': return wanted && some((item) => wanted.has(String(item)));
    case 'hasAllOf': return wanted && ((cell) => { const has = new Set(itemsOf(field, cell).map(String)); return wanted.size > 0 && [...wanted].every((item) => has.has(item)); });
    case 'isExactly': return wanted && ((cell) => { const has = new Set(itemsOf(field, cell).map(String)); return has.size === wanted.size && [...wanted].every((item) => has.has(item)); });
    case 'isWithin': {
      const place = isDateLike(operand) && (behaviour === 'date' || behaviour === 'dateTime') ? placeIn(daysOfRange(operand as DateRange, context.nowMs)) : null;
      return place && some((item) => place(String(item)) === 0);
    }
    case 'is': case 'lt': case 'lte': case 'gt': case 'gte': break;
    default: return null;
  }
  if (behaviour === 'date' || behaviour === 'dateTime') {
    if (!isDateLike(operand)) return null;
    const place = placeIn(dayOfOperand(operand as DateOperand, context.nowMs));
    const holds = { is: [0], lt: [-1], lte: [-1, 0], gt: [1], gte: [0, 1] }[operator];
    return some((item) => holds.includes(place(String(item))));
  }
  if (behaviour === 'checkbox') return typeof operand === 'boolean' ? (cell) => (field.type === 'lookup' ? itemsOf(field, cell).some((item) => item === operand) : (cell === true) === operand) : null;
  if (behaviour === 'number') {
    const limit = typeof operand === 'number' ? operand : typeof operand === 'string' && operand.trim() !== '' ? Number(operand) : NaN;
    if (Number.isNaN(limit)) return null;
    const compare = { is: (a: number) => a === limit, lt: (a: number) => a < limit, lte: (a: number) => a <= limit, gt: (a: number) => a > limit, gte: (a: number) => a >= limit }[operator];
    return some((item) => compare(Number(item)));
  }
  if (operator !== 'is') return null;
  return wanted && some((item) => wanted.has(String(item)));
}

const isDateLike = (operand: unknown): boolean => typeof operand === 'object' && operand !== null && 'mode' in operand;
/** null: no list, or a condition about the current user where there is none. */
function wantedItems(operand: unknown, context: FilterContext): Set<string> | null {
  if (Array.isArray(operand)) return new Set(operand.map(String));
  if (isActorOperand(operand)) {
    if (context.userId === null) return null;
    return (operand as { actor: string }).actor === 'currentUser' ? new Set([context.userId]) : new Set<string>([context.userId, ...context.usersInMyGroups]);
  }
  return typeof operand === 'string' || typeof operand === 'number' ? new Set([String(operand)]) : null;
}
