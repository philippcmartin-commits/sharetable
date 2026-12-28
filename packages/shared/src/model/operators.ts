import type { FieldType } from './fields.ts';
import { phrase } from '../language/speech.ts';

export const OPERATORS = [
  'is', 'isNot', 'contains', 'doesNotContain', 'isEmpty', 'isNotEmpty', 'lt', 'lte', 'gt', 'gte',
  'isAnyOf', 'isNoneOf', 'hasAnyOf', 'hasAllOf', 'hasNoneOf', 'isExactly', 'isWithin', 'fileNameContains', 'fileTypeIs',
] as const;
export type Operator = (typeof OPERATORS)[number];

const EMPTY = ['isEmpty', 'isNotEmpty'] as const;
const TEXT: readonly Operator[] = ['is', 'isNot', 'contains', 'doesNotContain', ...EMPTY];
const NUMBER: readonly Operator[] = ['is', 'isNot', 'lt', 'lte', 'gt', 'gte', ...EMPTY];
const DATE: readonly Operator[] = [...NUMBER, 'isWithin'];
const ONE_OF: readonly Operator[] = ['is', 'isNot', 'isAnyOf', 'isNoneOf', ...EMPTY];
const LIST: readonly Operator[] = ['hasAnyOf', 'hasAllOf', 'hasNoneOf', 'isExactly', ...EMPTY];

/** Type of a formula or rollup result. Decides the operators and how the value is shown. */
export const RESULT_TYPES = ['text', 'number', 'checkbox', 'date', 'dateTime', 'list'] as const;
export type ResultType = (typeof RESULT_TYPES)[number];
const BY_RESULT: Record<ResultType, readonly Operator[]> = {
  text: TEXT, number: NUMBER, checkbox: ['is'], date: DATE, dateTime: DATE, list: [...LIST, 'contains', 'doesNotContain'],
};

const BY_TYPE: Record<Exclude<FieldType, 'formula' | 'rollup'>, readonly Operator[]> = {
  text: TEXT, longText: TEXT, url: TEXT, email: TEXT, phone: TEXT,
  number: NUMBER, currency: NUMBER, percent: NUMBER, duration: NUMBER, rating: NUMBER, count: NUMBER, autonumber: NUMBER,
  checkbox: ['is'],
  singleSelect: ONE_OF, singleUser: ONE_OF, createdBy: ONE_OF, modifiedBy: ONE_OF,
  multiSelect: LIST, multiUser: LIST,
  link: BY_RESULT.list,
  /** A condition on a lookup is about its items: at least one of them matches. */
  lookup: [...new Set([...TEXT, ...DATE, ...LIST])],
  date: DATE, dateTime: DATE, createdTime: DATE, modifiedTime: DATE,
  attachment: ['fileNameContains', 'fileTypeIs', ...EMPTY],
  button: [],
};

/** What the checks need to know. For a lookup, `target` is the field it shows. */
export interface FieldShape { type: FieldType; options?: unknown; target?: FieldShape }
const resultOf = (field: FieldShape): ResultType | null =>
  (field.type === 'formula' || field.type === 'rollup' ? (field.options as { result: ResultType }).result : null);

export function operatorsFor(field: FieldShape): readonly Operator[] {
  const result = resultOf(field);
  if (result) return BY_RESULT[result];
  if (field.type === 'lookup' && field.target) return [...new Set([...operatorsFor(field.target), ...LIST])];
  return BY_TYPE[field.type as keyof typeof BY_TYPE];
}
const DATES: ReadonlySet<string> = new Set(['date', 'dateTime', 'createdTime', 'modifiedTime']);
const isDate = (field: FieldShape): boolean =>
  (field.type === 'lookup' && field.target ? isDate(field.target) : DATES.has(resultOf(field) ?? field.type));

const WITHOUT_VALUE: ReadonlySet<Operator> = new Set(EMPTY);
const WITH_TEXT: ReadonlySet<Operator> = new Set<Operator>(['contains', 'doesNotContain', 'fileNameContains', 'fileTypeIs']);
const WITH_LIST: ReadonlySet<Operator> = new Set<Operator>(['isAnyOf', 'isNoneOf', 'hasAnyOf', 'hasAllOf', 'hasNoneOf', 'isExactly']);

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
export const isActorOperand = (value: unknown): boolean => isObject(value) && 'actor' in value;

/** What is wrong with the right side, as far as that can be said without the field. null means fine. */
export function operandProblem(operator: Operator, value: unknown): string | null {
  if (WITHOUT_VALUE.has(operator)) return value === undefined ? null : phrase('This condition takes no value');
  if (value === undefined || value === null) return phrase('A value is missing');
  if (WITH_TEXT.has(operator)) return typeof value === 'string' && value !== '' ? null : phrase('A text is needed');
  if (WITH_LIST.has(operator)) return (Array.isArray(value) && value.length > 0) || isActorOperand(value) ? null : phrase('A list with at least one entry is needed');
  const range = isObject(value) && typeof value['mode'] === 'string' && /^(past|next|this)/.test(value['mode']);
  if (operator === 'isWithin') return range ? null : phrase('A period is needed');
  return range || Array.isArray(value) ? phrase('A single value is needed') : null;
}

/**
 * The full check when a filter is saved. Dates never take plain text, because the text says nothing about the time zone.
 * A value from an earlier step can only be checked when the step runs, so here only the operator and the zone count.
 */
export function operandProblemForField(field: FieldShape, operator: Operator, value: unknown): string | null {
  if (!operatorsFor(field).includes(operator)) return phrase('This field has no such condition');
  if (WITHOUT_VALUE.has(operator)) return operandProblem(operator, value);
  if (isObject(value) && 'expr' in value) return isDate(field) && !value['timeZone'] ? phrase('A date with a time zone is needed') : null;
  if (isDate(field) && !(isObject(value) && 'mode' in value) && !WITH_LIST.has(operator)) return phrase('A date with a time zone is needed');
  return operandProblem(operator, value);
}
