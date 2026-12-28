import { locale } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { realBase } from '../api/door.ts';

const KEEP_MS = 60_000;
const kept = new Map<string, { at: number; people: Promise<{ id: string; name: string }[]> }>();
/** People who can open the base, by name. Kept for a minute, because every filter and every cell asks for them. Behind a page the server says it only to those who can open the base as well. */
export function peopleOf(place: Id<'base'>): Promise<{ id: string; name: string }[]> {
  const baseId = realBase(place);
  const old = kept.get(baseId);
  if (old && Date.now() - old.at < KEEP_MS) return old.people;
  const people = call('peopleInBase', { params: { baseId } }).then(({ users }) => users.map(({ id, name }) => ({ id, name })).toSorted((a, b) => a.name.localeCompare(b.name, locale())));
  kept.set(baseId, { at: Date.now(), people });
  people.catch(() => { kept.delete(baseId); });
  return people;
}
