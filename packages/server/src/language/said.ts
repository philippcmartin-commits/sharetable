import { ENGLISH, phrase, spoken } from '@sharetable/shared';
import type { Said } from '@sharetable/shared';

/** Something with a message that is not in a language yet, because it can also go into a report that somebody else reads. */
export type Unsaid<T extends { message: string }> = Omit<T, 'message'> & { message: Said };
/** An error that people read, now or in a report that is kept. Its message is English, for the log. */
export class SaidError extends Error {
  readonly said: Said;
  constructor(said: Said) { super(spoken(said, ENGLISH)); this.said = said; }
}
/** The same for whoever is asking. */
export const saidNow = <T extends { message: Said }>(one: T): Omit<T, 'message'> & { message: string } => ({ ...one, message: spoken(one.message) });

/** "a, b, c", each in the language of whoever reads it. */
export const inARow = (parts: readonly Said[]): Said => (parts.length === 0 ? '' : parts.reduce((before, next) => ({ text: '{before}, {next}', values: { before, next } })));
/** "A. B" */
export const sentences = (first: Said, second: Said): Said => ({ text: '{first}. {second}', values: { first: asValue(first), second: asValue(second) } });
const MOST_NAMES = 5;
/** "“A”, “B”". From the sixth on they are only counted. */
export function quoted(names: readonly string[]): Said {
  const shown = inARow(names.slice(0, MOST_NAMES).map((name) => phrase('“{name}”', { name })));
  return names.length > MOST_NAMES ? phrase('{names} and {number} more', { names: shown, number: names.length - MOST_NAMES }) : shown;
}
/** As a value inside another text. A plain text there would stay in English, because it could be a name that somebody gave. */
export const asValue = (said: Said): Said => (typeof said === 'string' ? { text: said, values: {} } : said);
