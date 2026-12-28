import { PARCEL_LIMITS } from '@sharetable/shared';
import type { Id, Parcel } from '@sharetable/shared';
import { idFor } from '../ids.ts';
import { textAt } from '../loose.ts';

/** Everybody whom cells and comments name. */
export class People {
  readonly #known = new Map<Id<'user'>, Parcel['people'][number]>();
  /** Takes the forms of cells (`name`, `email`) and of mentions (`displayName`). null: nobody can be read out of it. */
  find(value: unknown): Id<'user'> | null {
    const [id, email] = [textAt(value, 'id'), textAt(value, 'email')];
    const key = id ?? email;
    if (key === undefined || key === '') return null;
    const user = idFor('user', key);
    const known = this.#known.get(user);
    if (!known && this.#known.size >= PARCEL_LIMITS.people) return null;
    const name = textAt(value, 'name') ?? textAt(value, 'displayName') ?? known?.name ?? email?.split('@')[0] ?? 'Unknown person'; // no text
    this.#known.set(user, { id: user, name: name.slice(0, 500), email: (email ?? known?.email ?? null)?.slice(0, 500) ?? null });
    return user;
  }
  get all(): Parcel['people'] { return [...this.#known.values()]; }
}
