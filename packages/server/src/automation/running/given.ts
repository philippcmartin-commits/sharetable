import { isId } from '@sharetable/shared';
import type { DateOperand, Field, Operand, Operator } from '@sharetable/shared';
import { behaviourOf, isCellError, shownField } from '../../data/cells/context.ts';
import { instantFrom } from '../../data/cells/validate.ts';
import { zoneOf } from '../../data/cells/fullText.ts';
import type { BaseSchema } from '../../data/memory/schema.ts';
import { dayOf } from '../../time/zones.ts';
import { StepFailure } from './failures.ts';
import { contextOf, entriesOf, textOf } from './text.ts';

/** A value from a step, and the field it was read from if there is one. */
export interface Given { value: unknown; source: Field | undefined }
type SelectField = Extract<Field, { type: 'singleSelect' | 'multiSelect' }>;
const LISTS: ReadonlySet<Field['type']> = new Set(['multiSelect', 'multiUser', 'link', 'attachment']);

/**
 * Brings a value from a step into a form that the data layer can convert for this field: single values out of lists and lookups,
 * IDs where the field knows them. Texts, numbers and dates are converted in `src/data/cells/convert.ts`.
 */
export function forField(field: Field, { value, source }: Given, base: BaseSchema): unknown {
  const entries = entriesOf(value).map((entry) => {
    if (isCellError(entry)) throw new StepFailure(`Field “${field.name}”: the value comes from a formula with an error (${entry.message}).`);
    if (field.type === 'singleSelect' || field.type === 'multiSelect') return optionId(field, entry) ?? entry;
    if (field.type === 'link' && typeof entry === 'string') return idsIn(entry) ?? entry;
    if (field.type === 'date' && typeof entry === 'string') return dayIn(entry, source ? zoneOf(shownField(source, contextOf(base)) ?? source, contextOf(base)) : base.timeZone) ?? entry;
    return entry;
  }).flat();
  // A list of names in one text is split by the data layer, so it stays a text.
  if (LISTS.has(field.type)) return entries.length === 1 && typeof entries[0] === 'string' && field.type !== 'attachment' ? entries[0] : entries;
  return entries.length > 1 ? entries : entries[0] ?? null;
}
/** An option of this very field stays the same one when it got another name. One of another field counts by its name. */
function optionId({ options: { options } }: SelectField, entry: unknown): string | undefined {
  const id = idOf(entry);
  return options.find((option) => option.id === id)?.id;
}
const idOf = (entry: unknown): unknown => (typeof entry === 'object' && entry !== null && 'id' in entry ? entry.id : entry);
/** "recA, recB" */
function idsIn(text: string): string[] | null {
  const parts = text.split(/[,\r\n]/).map((part) => part.trim()).filter((part) => part !== '');
  return parts.length > 0 && parts.every((part) => isId('record', part)) ? parts : null;
}
/** The day of a moment. A time with its difference to UTC names its own day; one in UTC falls on a day only in some zone. */
function dayIn(text: string, timeZone: string): string | null {
  const at = instantFrom(text);
  if (at === null) return null;
  return text.endsWith('Z') ? dayOf(at, timeZone) : text.slice(0, 10);
}

/**
 * The right side of a condition about this field. undefined: the value is empty, and then the condition matches nothing. A condition
 * that would match everything because a value is missing could change or delete the wrong records.
 */
export function asOperand(field: Field, operator: Operator, given: Given, timeZone: string, base: BaseSchema): Operand | undefined {
  const say = (problem: string): never => { throw new StepFailure(`The condition on “${field.name}” ${problem}`); };
  const context = contextOf(base);
  const entries = entriesOf(given.value);
  if (entries.length === 0) return undefined;
  if (entries.some(isCellError)) return say('compares with a formula that has an error.');
  if (['contains', 'doesNotContain', 'fileNameContains', 'fileTypeIs'].includes(operator)) return textOf(given.value, given.source, base) || undefined;
  if (operator === 'isWithin') return say('needs a period, not a value from a step.');
  const shown = shownField(field, context);
  const behaviour = behaviourOf(field, context);
  const key = (entry: unknown): string => {
    if (behaviour === 'option' && (shown?.type === 'singleSelect' || shown?.type === 'multiSelect')) {
      const name = textOf(entry, undefined, base).toLowerCase();
      return optionId(shown, entry) ?? shown.options.options.find((option) => option.name.toLowerCase() === name)?.id ?? String(idOf(entry));
    }
    const id = idOf(entry);
    if (behaviour === 'user' || behaviour === 'link') return isId(behaviour === 'user' ? 'user' : 'record', id) ? id : say(`needs a ${behaviour === 'user' ? 'person' : 'record'}, not a text.`);
    return behaviour === 'list' && typeof id === 'string' ? id : textOf(entry, given.source, base);
  };
  if (!['is', 'isNot', 'lt', 'lte', 'gt', 'gte'].includes(operator)) return entries.flatMap((entry) => (behaviour === 'link' && typeof entry === 'string' ? idsIn(entry) ?? entry : entry)).map(key);
  if (entries.length > 1) return say(`takes one value, but the step gives ${entries.length}.`);
  const [entry] = entries;
  switch (behaviour) {
    case 'date': case 'dateTime': return dateOperand(entry, timeZone) ?? say('needs a date.');
    case 'number': {
      const number = typeof entry === 'number' ? entry : Number(textOf(entry, undefined, base).trim().replace(/(?<=\d),(?=\d{3}\b)/g, ''));
      return Number.isFinite(number) ? number : say('needs a number.');
    }
    case 'checkbox': return typeof entry === 'boolean' ? entry : say('needs yes or no.');
    default: return key(entry);
  }
}
/** null: this is no date. */
export function dateOperand(entry: unknown, timeZone: string): DateOperand | null {
  if (typeof entry !== 'string') return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(entry) && !Number.isNaN(Date.parse(entry)) ? entry : instantFrom(entry) === null ? null : dayOf(Date.parse(entry), timeZone);
  return date === null ? null : { mode: 'exactDate', date, timeZone };
}
