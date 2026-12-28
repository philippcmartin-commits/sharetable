import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { AppError } from '@sharetable/shared';
import type { AirtableBases, AirtableLook, Id } from '@sharetable/shared';
import type { Moving } from '../../data/moving/moving.ts';
import type { Room, WorkPlace } from '../files/place.ts';
import { AIRTABLE, AirtableApi, AirtableTrouble, troubleIn } from './api.ts';
import type { Addresses } from './api.ts';
import { lookAtBase, PATIENCE_SECONDS } from './look.ts';
import { readBase } from './read.ts';
import { Token } from './token.ts';

/** For an answer that somebody waits for, with all its requests. */
const LONGEST_LOOK_MS = 90_000;
interface Parts { moving: Moving; place: WorkPlace; clock: () => number; /** For tests. */ addresses?: Addresses }
interface Importing {
  token: string; baseId: string; name: string | undefined; timeZone: string; withComments: boolean; workspaceId: Id<'workspace'>; userId: Id<'user'>;
  /** Whom the person may know here. */ mayMatch(userId: Id<'user'>): boolean; /** The right to make a base. Asked again at the end. */ need(): void;
}

/** Bases out of Airtable. Reads only: nothing there is ever changed. */
export class AirtableMoves {
  readonly #parts: Parts;
  readonly #addresses: Addresses;
  /** Who has one on its way. */ readonly #busy = new Set<Id<'user'>>();
  constructor(parts: Parts) { this.#parts = parts; this.#addresses = parts.addresses ?? AIRTABLE; }
  #now(): string { return new Date(this.#parts.clock()).toISOString(); }

  bases(token: string): Promise<AirtableBases> {
    return this.#answered(token, async (own, signal) => ({ bases: await new AirtableApi({ token: own, signal, addresses: this.#addresses, patienceSeconds: PATIENCE_SECONDS }).bases() }));
  }
  look({ token, baseId, timeZone }: Pick<Importing, 'token' | 'baseId' | 'timeZone'>): Promise<AirtableLook> {
    return this.#answered(token, (own, signal) => lookAtBase({ token: own, baseId, timeZone, addresses: this.#addresses, signal, now: this.#now(), check: (parcel) => this.#parts.moving.look(parcel) }));
  }
  /** Answers at once. The token is in memory until the work is over, and nowhere else. */
  start({ token, baseId, name, timeZone, withComments, workspaceId, userId, mayMatch, need }: Importing): Id<'move'> {
    if (this.#busy.has(userId)) throw new AppError('alreadyRunning', 'You are already moving a base from Airtable. Wait until it is done, or stop it.');
    const own = new Token(token);
    const place: { folder: Room | null } = { folder: null };
    this.#busy.add(userId);
    try {
      return this.#parts.moving.unpack({
        workspaceId, userId, name: name ?? null, people: { match: 'email', mayMatch }, need,
        from: async (progress) => {
          const folder = place.folder = await this.#parts.place.room();
          for (const name of ['records', 'files']) await mkdir(join(folder.path, name));
          await readBase({ token: own, baseId, timeZone, withComments, folder, progress, addresses: this.#addresses, now: this.#now() });
          own.forget();
          return folder.path;
        },
        over: async () => { own.forget(); this.#busy.delete(userId); await place.folder?.leave(); },
      }).id;
    } catch (error) { own.forget(); this.#busy.delete(userId); throw error; }
  }

  async #answered<T>(token: string, work: (token: Token, signal: AbortSignal) => Promise<T>): Promise<T> {
    const own = new Token(token);
    const late = new AirtableTrouble('unreachable');
    const stopping = new AbortController();
    const timer = setTimeout(() => { stopping.abort(late); }, LONGEST_LOOK_MS);
    try { return await work(own, stopping.signal); } catch (error) {
      const trouble = troubleIn(error);
      throw trouble instanceof AirtableTrouble ? refusalOf(trouble) : trouble;
    } finally { clearTimeout(timer); own.forget(); }
  }
}
function refusalOf({ kind }: AirtableTrouble): AppError {
  if (kind === 'refused') return new AppError('invalidValue', 'Airtable did not accept this token, or it has no right to read this. It needs “schema.bases:read” and “data.records:read”, and access to the base.', { path: ['token'] });
  if (kind === 'gone') return new AppError('invalidValue', 'This token can’t see this base', { path: ['baseId'] });
  return new AppError('busy', kind === 'unreachable' || kind === 'expired' ? 'Airtable does not answer right now. Try again in a while.' : 'The answer of Airtable could not be read. Try again in a while.', { retryAfter: 30 });
}
