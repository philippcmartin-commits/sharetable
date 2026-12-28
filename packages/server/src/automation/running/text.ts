import type { Field, Id, StoredCell } from '@sharetable/shared';
import { behaviourOf, isCellError } from '../../data/cells/context.ts';
import type { CellContext } from '../../data/cells/context.ts';
import { plainNumber } from '../../data/cells/fullText.ts';
import { cellText } from '../../data/cells/text.ts';
import type { BaseSchema } from '../../data/memory/schema.ts';
import { StepFailure } from './failures.ts';

/** Enough for any cell, and too little to fill the memory with a text that grows from step to step. */
const MAX_TEXT = 1_000_000;

/** Values of steps bring their own names, so only fields and the time zone come from the base. */
export const contextOf = (base: BaseSchema): CellContext => ({ field: (id) => base.fields.get(id), timeZone: base.timeZone, linkName: () => '', user: () => undefined, file: () => undefined });

/** Single values: lists in lists are opened, a lookup gives its values, blanks are left out. */
export function entriesOf(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.flatMap(entriesOf);
  if (value === null || value === undefined || value === '') return [];
  return isLookupItem(value) ? entriesOf(value.value) : [value];
}
const isLookupItem = (value: unknown): value is { linkedRecordId: Id<'record'>; value: unknown } => typeof value === 'object' && value !== null && 'linkedRecordId' in value && 'value' in value;

/** A value inside a text: names instead of IDs, lists with ", ". `source` is the field it was read from; numbers and dates look as they do there. */
export function textOf(value: unknown, source: Field | undefined, base: BaseSchema): string {
  const context = contextOf(base);
  return limited(entriesOf(value).map((one) => entryText(one, source, context)).filter((part) => part !== '').join(', '));
}
export function limited(text: string): string {
  if (text.length > MAX_TEXT) throw new StepFailure('This makes a text of more than a million characters. Use fewer records or fields.');
  return text;
}
function entryText(value: unknown, source: Field | undefined, context: CellContext): string {
  if (typeof value === 'object' && value !== null) {
    if (isCellError(value)) return '#ERROR';
    if ('name' in value) return String(value.name);
    if ('filename' in value) return String(value.filename);
    return 'id' in value ? String(value.id) : JSON.stringify(value);
  }
  if (source && looksAsIn(source, value, context)) return cellText(source, value as StoredCell, context);
  return typeof value === 'number' ? plainNumber(value) : String(value);
}
/** The value can be older than the settings of its field, for example a text from a field that shows dates now. */
function looksAsIn(source: Field, value: unknown, context: CellContext): boolean {
  switch (behaviourOf(source, context)) {
    case 'number': return typeof value === 'number';
    case 'checkbox': return typeof value === 'boolean';
    case 'date': case 'dateTime': return typeof value === 'string' && !Number.isNaN(Date.parse(value));
    default: return false;
  }
}
