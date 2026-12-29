import { isGroup, operandProblemForField, operatorsFor, t } from '@toastable/shared';
import type { BaseDescription, Condition, FieldDescription, FieldShape, FilterGroup, Operand, Operator } from '@toastable/shared';
import { fieldIn, isNumeric, lookOf, shownBy } from '../fields/look.ts';
import { dayZoneOf } from '../fields/zones.ts';

/** What stands between field and value. Dates have words of their own. */
const NAMES: Readonly<Record<Operator, string>> = {
  is: t('is'), isNot: t('is not'), contains: t('contains'), doesNotContain: t('does not contain'), isEmpty: t('is empty'), isNotEmpty: t('is not empty'), lt: '<', lte: '≤', gt: '>', gte: '≥',
  isAnyOf: t('is any of'), isNoneOf: t('is none of'), hasAnyOf: t('has any of'), hasAllOf: t('has all of'), hasNoneOf: t('has none of'), isExactly: t('is exactly'), isWithin: t('is within'),
    fileNameContains: t('has a file named like'), fileTypeIs: t('has a file of type'),
};
const DATE_NAMES: Partial<Record<Operator, string>> = { lt: t('is before'), lte: t('is on or before'), gt: t('is after'), gte: t('is on or after') };
export const operatorName = (operator: Operator, kind: ValueKind): string => (kind === 'day' ? DATE_NAMES[operator] : undefined) ?? NAMES[operator];

/** What is needed on the right side. `options`: choices of the field, `people`, `records` by ID. */
export type ValueKind = 'none' | 'text' | 'number' | 'checkbox' | 'day' | 'period' | 'options' | 'people' | 'records' | 'texts';
type Base = Pick<BaseDescription, 'tables' | 'timeZone'>;

/** A lookup is judged by what it looks at. */
function shapeOf(field: FieldDescription, base: Base, depth = 0): FieldShape {
  const target = depth < 10 ? shownBy(field, base) : null;
  return { type: field.type, options: field.options, ...(target ? { target: shapeOf(target, base, depth + 1) } : {}) };
}
/** The field whose options, people or records can be chosen. */
export function sourceOf(field: FieldDescription, base: Base, depth = 0): FieldDescription {
  const target = depth < 10 ? shownBy(field, base) : null;
  return target ? sourceOf(target, base, depth + 1) : field;
}
export const operatorsOf = (field: FieldDescription, base: Base): readonly Operator[] => operatorsFor(shapeOf(field, base));
export function valueKind(field: FieldDescription, operator: Operator, base: Base): ValueKind {
  if (operator === 'isEmpty' || operator === 'isNotEmpty') return 'none';
  if (operator === 'isWithin') return 'period';
  if (['contains', 'doesNotContain', 'fileNameContains', 'fileTypeIs'].includes(operator)) return 'text';
  const look = lookOf(field, base);
  switch (look.as) {
    case 'option': return 'options';
    case 'user': return 'people';
    case 'record': return 'records';
    case 'checkbox': return 'checkbox';
    case 'date': case 'dateTime': return 'day';
    default: return isNumeric(look) || look.as === 'rating' ? 'number' : isMany(operator) ? 'texts' : 'text';
  }
}
export const isMany = (operator: Operator): boolean => ['isAnyOf', 'isNoneOf', 'hasAnyOf', 'hasAllOf', 'hasNoneOf', 'isExactly'].includes(operator);

/** Where a condition begins when its field or operator was just chosen. undefined: the person has to say. */
function firstValue(kind: ValueKind, timeZone: string): Operand | undefined {
  switch (kind) {
    case 'checkbox': return true;
    case 'day': return { mode: 'today', timeZone };
    case 'period': return { mode: 'thisWeek', timeZone };
    default: return undefined;
  }
}
export function newCondition(field: FieldDescription, base: Base): Condition {
  const operators = operatorsOf(field, base);
  const operator = operators.find((one) => ['contains', 'isAnyOf', 'hasAnyOf'].includes(one)) ?? operators[0] ?? 'isEmpty';
  const value = firstValue(valueKind(field, operator, base), dayZoneOf(field, base));
  return { fieldId: field.id, operator, ...(value === undefined ? {} : { value }) };
}
/** The value stays if it still means something with the other operator. */
export function withOperator<C extends Pick<Condition, 'operator' | 'value'>>(condition: C, operator: Operator, field: FieldDescription, base: Base): C {
  const [before, kind] = [valueKind(field, condition.operator, base), valueKind(field, operator, base)];
  const value = before === kind && isMany(condition.operator) === isMany(operator) ? condition.value : firstValue(kind, dayZoneOf(field, base));
  const { value: _, ...rest } = condition;
  return { ...rest, operator, ...(value === undefined ? {} : { value }) } as C;
}
/** null: complete. Otherwise what is missing. A condition on a field that this person can't see is left as it is. */
export function problemOf(condition: Condition, base: Base): string | null {
  const field = fieldIn(base, condition.fieldId);
  if (!field) return null;
  const problem = operandProblemForField(shapeOf(field, base), condition.operator, condition.value);
  return problem === null ? unfinishedDate(condition) : MISSING[valueKind(field, condition.operator, base)] ?? problem;
}
const MISSING: Partial<Record<ValueKind, string>> = {
  text: t('Enter a text.'), texts: t('Enter at least one text.'), number: t('Enter a number, for example 12.5.'), options: t('Choose an option.'),
  people: t('Choose someone.'), records: t('Choose a record.'), day: t('Choose a day.'), period: t('Choose a period.'),
};
const MOST_DAYS = 36_500;
/** An emptied date or number of days is kept as such while it is written, so that nobody takes the old value for what they see. */
function unfinishedDate({ value }: Condition): string | null {
  if (typeof value !== 'object' || !('mode' in value)) return null;
  if ('date' in value) return value.date === '' ? t('Choose a date.') : null;
  if (!('days' in value)) return null;
  const least = value.mode === 'pastDays' || value.mode === 'nextDays' ? 1 : 0;
  return Number.isInteger(value.days) && value.days >= least && value.days <= MOST_DAYS ? null : t('Enter a number of days from {least} to {most}.', { least, most: MOST_DAYS });
}
/** `path`: the places in the groups, joined with dots. */
export interface Problem { path: string; message: string }
/** The first place where something is missing. null: the filter is complete as it is shown. */
export function firstProblem(filter: FilterGroup, base: Base, above = ''): Problem | null {
  for (const [index, item] of filter.items.entries()) {
    const path = `${above}${index}`;
    const message = isGroup(item) ? (item.items.length === 0 ? t('This group is empty. Add a condition, or remove the group.') : null) : problemOf(item, base);
    if (message !== null) return { path, message };
    const inside = isGroup(item) ? firstProblem(item, base, `${path}.`) : null;
    if (inside) return inside;
  }
  return null;
}
/** Without conditions that someone is still writing, and without groups that are empty then. null: nothing is left. */
export function complete(filter: FilterGroup, base: Base): FilterGroup | null {
  const items = filter.items.flatMap((item): FilterGroup['items'] => { if (!isGroup(item)) return problemOf(item, base) === null ? [item] : []; const inner = complete(item, base); return inner ? [inner] : []; });
  return items.length > 0 ? { match: filter.match, items } : null;
}
