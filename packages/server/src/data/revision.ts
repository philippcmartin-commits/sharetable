import { createHash } from 'node:crypto';

/** The order of the keys says nothing, and what was read from the database again can have another one. */
const inOrder = (_key: string, value: unknown): unknown => (typeof value === 'object' && value !== null && !Array.isArray(value)
  ? Object.fromEntries(Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1))) : value);
/** The whole of it, where somebody could gain from two contents with the same one. */
export const digestOf = (content: unknown): string => createHash('sha256').update(JSON.stringify(content, inOrder)).digest('base64url');
/**
 * A short text that is another one as soon as the content is another one. Whoever changes something sends back the revision they saw.
 * Only give it what the person can see: from the text, someone could try out what a hidden value is.
 */
export const revisionOf = (content: unknown): string => digestOf(content).slice(0, 16);
