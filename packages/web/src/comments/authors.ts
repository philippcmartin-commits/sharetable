import { createContext } from 'react';
import { locale } from '@sharetable/shared';
import type { ReadComment } from '@sharetable/shared';
import type { Person } from './mentioning.ts';

/** Who wrote under this record. A page of an interface has no list of people, so these are offered behind an "@" there. */
export const Authors = createContext<readonly Person[]>([]);
export function authorsOf(comments: readonly ReadComment[]): Person[] {
  const all = new Map(comments.flatMap(({ author, own }) => (author && !own ? [[author.id, { id: author.id, name: author.name }] as const] : [])));
  return [...all.values()].toSorted((one, other) => one.name.localeCompare(other.name, locale()));
}
