import { at, isLoose, textAt } from '../loose.ts';

type Plain = string | number | boolean;
/** The word for an error in our results, so that the comparison finds two errors alike. */
const ERROR = '#ERROR';

/** One value of Airtable as people see it: names of people, options and files, numbers as numbers. null: empty. */
function plainOne(value: unknown): Plain | null {
  if (typeof value === 'string') return value === '' ? null : value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (!isLoose(value)) return null;
  // A number that is none, an infinite one, a formula that failed.
  if (at(value, 'specialValue') !== undefined || at(value, 'error') !== undefined) return ERROR;
  if (at(value, 'state') !== undefined && at(value, 'value') !== undefined) return textAt(value, 'state') === 'error' ? null : plainOne(at(value, 'value'));
  return textAt(value, 'name') ?? textAt(value, 'filename') ?? textAt(value, 'text') ?? textAt(value, 'label') ?? textAt(value, 'email') ?? JSON.stringify(value);
}
/** A list of lists is one list. */
export function plainOf(value: unknown): Plain | Plain[] | null {
  if (!Array.isArray(value)) return plainOne(value);
  const all = (value.flat(5) as unknown[]).flatMap((one) => plainOne(one) ?? []);
  return all.length > 0 ? all : null;
}
export const textOf = (value: unknown): string => [plainOf(value) ?? []].flat().join(', ');
