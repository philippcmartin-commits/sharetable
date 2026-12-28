import type { Id } from './ids.ts';

/** How a person is mentioned in the text of a comment: "@[usr…]". The app draws the name. */
export const mentionOf = (userId: Id<'user'>): string => `@[${userId}]`;
/** Everyone mentioned, each once, in the order of the text. Whether they exist is not looked at. */
export const mentionsIn = (text: string): Id<'user'>[] => [...new Set([...text.matchAll(/@\[(usr[A-Za-z0-9]{14})\]/g)].map((match) => match[1] as Id<'user'>))];
/** The text with names instead of IDs. `nameOf` answers null for someone the reader doesn't know. */
export const withNames = (text: string, nameOf: (userId: Id<'user'>) => string | null): string =>
  text.replace(/@\[(usr[A-Za-z0-9]{14})\]/g, (_, id: string) => `@${nameOf(id as Id<'user'>) ?? '…'}`);
