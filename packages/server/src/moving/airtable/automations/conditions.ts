import { operandProblem, operandProblemForField, operandSchema, operatorsFor, phrase } from '@sharetable/shared';
import type { FieldShape, FilterGroup, FindGroup, Id, Operand, Operator, StepConditionGroup } from '@sharetable/shared';
import type { PlannedField } from '../fields/planned.ts';
import { at, isLoose, listAt, numberAt, textAt } from '../loose.ts';
import { NoCounterpart } from './names.ts';
import type { Names } from './names.ts';
import { expressionOf, fixedIn, refOf } from './values.ts';

const SAME: Readonly<Record<string, Operator>> = {
  '=': 'is', is: 'is', equals: 'is', '!=': 'isNot', '≠': 'isNot', isNot: 'isNot', contains: 'contains', doesNotContain: 'doesNotContain',
  isEmpty: 'isEmpty', isNotEmpty: 'isNotEmpty',
  '<': 'lt', isLessThan: 'lt', isBefore: 'lt', '>': 'gt', isGreaterThan: 'gt', isAfter: 'gt', '<=': 'lte', '≤': 'lte', isLessThanOrEqualTo: 'lte', isOnOrBefore: 'lte',
  '>=': 'gte', '≥': 'gte', isGreaterThanOrEqualTo: 'gte', isOnOrAfter: 'gte',
  isAnyOf: 'isAnyOf', isNoneOf: 'isNoneOf', hasAnyOf: 'hasAnyOf', hasAllOf: 'hasAllOf', hasNoneOf: 'hasNoneOf', isExactly: 'isExactly', '|': 'hasAnyOf', '&': 'hasAllOf',
  isWithin: 'isWithin', filename: 'fileNameContains', fileNameContains: 'fileNameContains', filetype: 'fileTypeIs', fileType: 'fileTypeIs', fileTypeIs: 'fileTypeIs',
};
/** Of one value and of a list, whichever the field has. */
const OTHERWISE: Partial<Record<Operator, Operator>> = { is: 'isExactly', isAnyOf: 'hasAnyOf', isNoneOf: 'hasNoneOf', hasAnyOf: 'isAnyOf', hasNoneOf: 'isNoneOf', isExactly: 'is' };
const RANGES: Readonly<Record<string, string>> = {
  pastNumberOfDays: 'pastDays', nextNumberOfDays: 'nextDays', theNextNumberOfDays: 'nextDays', thePastNumberOfDays: 'pastDays',
  numberOfDaysAgo: 'daysAgo', numberOfDaysFromNow: 'daysFromNow', theNextWeek: 'nextWeek', theNextMonth: 'nextMonth', theNextYear: 'nextYear',
  thePastWeek: 'pastWeek', thePastMonth: 'pastMonth', thePastYear: 'pastYear', thisCalendarWeek: 'thisWeek', thisCalendarMonth: 'thisMonth', thisCalendarYear: 'thisYear',
};
const MOST_DEPTH = 5;

interface Shape { operator: Operator; field: PlannedField | null; shape: FieldShape | null }
function operatorOf(value: unknown, field: PlannedField | null): Shape {
  const there = textAt(value, 'operator') ?? '';
  const operator = Object.hasOwn(SAME, there) ? SAME[there] : undefined;
  if (operator === undefined) throw new NoCounterpart(phrase('The condition “{name}” doesn’t exist here', { name: there.slice(0, 40) }));
  // What a formula or a lookup gives is only clear once the base is here.
  const { type, options } = field?.field ?? {};
  const shape = field && type && type !== 'formula' && type !== 'rollup' && type !== 'lookup' ? { type, options } : null;
  if (!shape || operatorsFor(shape).includes(operator)) return { operator, field, shape };
  const other = OTHERWISE[operator];
  if (other !== undefined && operatorsFor(shape).includes(other)) return { operator: other, field, shape };
  throw new NoCounterpart(phrase('This kind of field has no such condition here'));
}

/** The right side of a condition, if it is fixed. */
function operandOf(there: unknown, { operator, field, shape }: Shape, timeZone: string): Operand | undefined {
  if (operator === 'isEmpty' || operator === 'isNotEmpty') return undefined;
  let value = fixedIn(there);
  if (isLoose(value) && textAt(value, 'mode') !== undefined) {
    const mode = textAt(value, 'mode') ?? '';
    const days = numberAt(value, 'days') ?? numberAt(value, 'numberOfDays');
    const date = textAt(value, 'date') ?? textAt(value, 'exactDate');
    value = { mode: Object.hasOwn(RANGES, mode) ? RANGES[mode] : mode, timeZone: zoneIn(value) ?? timeZone, ...(days === undefined ? {} : { days }), ...(date === undefined ? {} : { date: date.slice(0, 10) }) };
  } else if (typeof value === 'string' && shape && ['date', 'dateTime', 'createdTime', 'modifiedTime'].includes(shape.type) && /^\d{4}-\d\d-\d\d/.test(value)) value = { mode: 'exactDate', date: value.slice(0, 10), timeZone };
  else if (field?.reads.how === 'choices') {
    const { ids } = field.reads;
    const one = (name: unknown): unknown => (typeof name === 'string' ? ids.get(name) ?? name : textAt(name, 'id') ?? name);
    value = Array.isArray(value) ? value.map(one) : one(value);
  }
  else if (isLoose(value)) value = textAt(value, 'id');
  const isList = ['isAnyOf', 'isNoneOf', 'hasAnyOf', 'hasAllOf', 'hasNoneOf', 'isExactly'].includes(operator);
  if (isList && typeof value === 'string') value = [value];
  if (!isList && Array.isArray(value) && value.length === 1) value = value[0];
  const parsed = operandSchema.safeParse(value);
  if (!parsed.success || (shape ? operandProblemForField(shape, operator, parsed.data) : operandProblem(operator, parsed.data)) !== null) throw new NoCounterpart(phrase('The value of a condition can’t be used here'));
  return parsed.data;
}
const zoneIn = (value: unknown): string | undefined => { const zone = textAt(value, 'timeZone'); return zone === 'utc' ? 'UTC' : zone === 'client' ? undefined : zone; };

const rightOf = (one: unknown): unknown => at(one, 'right') ?? at(one, 'value');
/** Something there that is worked out while it runs. */
const isWorkedOut = (value: unknown): boolean => value !== undefined && value !== null && typeof value === 'object' && fixedIn(value) === undefined;
const itemsIn = (group: unknown): readonly unknown[] | null => [group, at(group, 'conditions'), at(group, 'filterSet')].find((one): one is unknown[] => Array.isArray(one)) ?? null;

function groupOf<Leaf>(group: unknown, leaf: (one: unknown) => Leaf, depth = 1): { match: 'all' | 'any'; items: (Leaf | { match: 'all' | 'any'; items: never[] })[] } {
  const items = itemsIn(group);
  if (!items || depth > MOST_DEPTH) throw new NoCounterpart(phrase('This program doesn’t know this form of conditions'));
  // One condition less can mean more records, so it is all of them or none.
  return { match: textAt(group, 'conjunction') === 'or' ? 'any' : 'all', items: items.map((one) => (itemsIn(one) ? groupOf(one, leaf, depth + 1) as never : leaf(one))) };
}
function fieldOf(one: unknown, names: Names): { fieldId: Id<'field'>; field: PlannedField } {
  const left = at(one, 'left');
  const field = names.field(textAt(one, 'fieldId')) ?? names.field(textAt(one, 'columnId')) ?? names.field(fixedIn(left)) ?? names.field(textAt(left, 'fieldId')) ?? names.field(listAt(left, 'path').at(-1));
  if (!field) throw new NoCounterpart(phrase('A condition is about a field that isn’t there'));
  return { fieldId: field.field.id, field };
}

/** For a trigger: all values are fixed. */
export const filterOf = (group: unknown, names: Names): FilterGroup => groupOf(group, (one) => {
  const { fieldId, field } = fieldOf(one, names);
  const shape = operatorOf(one, field);
  if (isWorkedOut(rightOf(one))) throw new NoCounterpart(phrase('A condition of a trigger can only compare with a fixed value'));
  return { fieldId, ...withValue(shape.operator, operandOf(rightOf(one), shape, names.timeZone)) };
});
/** For the step that looks for records. */
export const findingOf = (group: unknown, names: Names): FindGroup => groupOf(group, (one) => {
  const { fieldId, field } = fieldOf(one, names);
  const shape = operatorOf(one, field);
  return { fieldId, ...withValue(shape.operator, valueOf(one, shape, names)) };
});
/** For a branch: the left side can be anything. */
export const branchingOf = (group: unknown, names: Names): StepConditionGroup => groupOf(group, (one) => {
  const left = at(one, 'left');
  const { expression, field } = at(left, '$ref') === undefined ? { expression: expressionOf(left, names), field: null } : refOf(left, names);
  const shape = operatorOf(one, field);
  return { left: expression, ...withValue(shape.operator, valueOf(one, shape, names)) };
});
type FromStep = { expr: ReturnType<typeof expressionOf>; timeZone: string };
const valueOf = (one: unknown, shape: Shape, names: Names): Operand | FromStep | undefined =>
  (isWorkedOut(rightOf(one)) ? { expr: expressionOf(rightOf(one), names), timeZone: names.timeZone } : operandOf(rightOf(one), shape, names.timeZone));
const withValue = <T>(operator: Operator, value: T | undefined): { operator: Operator; value?: T } => (value === undefined ? { operator } : { operator, value });
