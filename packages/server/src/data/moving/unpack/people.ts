import { isId, phrase } from '@sharetable/shared';
import type { Id, Parcel } from '@sharetable/shared';
import type { Database } from '../../../db/open.ts';
import { prepared } from '../../memory/statements.ts';
import type { Leftovers } from '../parcel/left.ts';
import type { Renewal } from '../parcel/renew.ts';
import { fittingName } from './names.ts';

/**
 * Who the people of a parcel are here. `same`: it was packed in this installation, so their IDs are the ones here. `names`: nobody is matched.
 * `email`: whoever has the same address, if `mayMatch` says that the person who unpacks may know them. Everybody else stays as a name.
 */
export type PeopleChoice = { match: 'same' } | { match: 'names' } | { match: 'email'; mayMatch(userId: Id<'user'>): boolean };
interface Place { db: Database; baseId: Id<'base'>; renewal: Renewal; left: Leftovers; now: string }

export class ArrivingPeople {
  readonly #place: Place;
  readonly #choice: PeopleChoice;
  readonly #there: ReadonlyMap<string, Parcel['people'][number]>;
  /** Old to new. null: nobody knows who that was. */ readonly #found = new Map<string, Id<'user'> | null>();
  constructor(place: Place, choice: PeopleChoice, people: Parcel['people']) {
    this.#place = place;
    this.#choice = choice;
    this.#there = new Map(people.map((one) => [one.id, one]));
  }

  /** The person here. Somebody without an account gets a row for the name, but only if something names them. Inside a transaction. */
  find(old: unknown): Id<'user'> | null {
    if (!isId('user', old)) return null;
    let found = this.#found.get(old);
    if (found === undefined) this.#found.set(old, found = this.#match(old));
    return found;
  }
  /** Everybody whom the settings name. */
  findIn(text: string): void {
    for (const [old] of text.matchAll(/(?<![A-Za-z0-9])usr[A-Za-z0-9]{14}(?![A-Za-z0-9])/g)) {
      const here = this.find(old);
      if (here) this.#place.renewal.know('user', old as Id<'user'>, here);
    }
  }

  #match(old: Id<'user'>): Id<'user'> | null {
    const { db, baseId, renewal, left, now } = this.#place;
    const person = this.#there.get(old);
    if (!person) return null;
    if (this.#choice.match === 'same' && prepared(db, 'SELECT 1 FROM users WHERE id = ? AND came_with IS NULL').get(old)) return old;
    if (this.#choice.match === 'email' && person.email) {
      const id = prepared(db, "SELECT id FROM users WHERE email = ? AND status = 'active' AND came_with IS NULL").get(person.email.trim())?.['id'] as Id<'user'> | undefined;
      if (id && this.#choice.mayMatch(id)) return id;
    }
    const id = renewal.id('user', old);
    const name = fittingName(person.name, 'Unknown person'); // no text
    prepared(db, "INSERT INTO users (id, email, name, password_hash, status, created_at, came_with) VALUES (?, '', ?, '', 'removed', ?, ?)").run(id, name, now, baseId);
    if (this.#choice.match !== 'same') left.add({ where: name, what: 'person', how: 'changed', why: phrase('This person has no account that could be matched, so only the name is there') });
    return id;
  }
}
