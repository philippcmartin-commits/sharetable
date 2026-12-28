import type { Field, Id } from '@sharetable/shared';
import type { BaseSchema } from '../../data/memory/schema.ts';
import { instantFrom } from '../../data/cells/validate.ts';

/**
 * Values of a script as the data layer takes them. Scripts are strict like the API: nothing is guessed from a text. Two things more are
 * understood, because scripts write them all the time: an option by its bare name, and a `Date` for a field that only has a day (in UTC, like
 * everything in a script). A name without an option is an error and never becomes a new one.
 */
export const cellsFrom = (schema: BaseSchema | null, fields: Readonly<Record<Id<'field'>, unknown>>): Record<Id<'field'>, unknown> =>
  Object.fromEntries(Object.entries(fields).map(([id, value]) => [id, valueFor(schema?.fields.get(id as Id<'field'>), value)]));

function valueFor(field: Field | undefined, value: unknown): unknown {
  if (field?.type === 'singleSelect' || field?.type === 'multiSelect') {
    const { options } = field.options;
    const one = (entry: unknown): unknown => (typeof entry === 'string' && entry !== '' && !options.some(({ id }) => id === entry) ? { name: entry } : entry);
    return Array.isArray(value) ? value.map(one) : one(value);
  }
  if (field?.type === 'date' && typeof value === 'string' && instantFrom(value) !== null) return value.slice(0, 10);
  return value;
}
