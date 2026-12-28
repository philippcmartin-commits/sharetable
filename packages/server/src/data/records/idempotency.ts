import { createHash } from 'node:crypto';
import { AppError, phrase } from '@sharetable/shared';
import type { Actor, Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { companionNow, savedTogether } from '../../db/together.ts';
import { doorQuery } from '../gate.ts';
import type { Gate } from '../gate.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordStore } from './store.ts';
import type { Alongside } from './write.ts';

const MAX_KEY_LENGTH = 200;
const KEPT_MS = 24 * 60 * 60_000;
/** All that is kept of an answer. The records are read again with the rights of the moment. */
export interface Done { ids: Id<'record'>[]; created: Id<'record'>[]; /** See `Copies`. */ leftOut?: Id<'field'>[] }
/** Without a door: a link to a form, which has none. */
type Asking = Pick<Gate, 'actor'> & Partial<Pick<Gate, 'door'>>;
/** `request`: everything that makes it this request, such as route, table and body. The door is added here. Only its hash is stored. */
interface OnceOnly { key: string | undefined; request: unknown }
/** What a key has to do in the end: answer from the first time, or save that it is done. */
interface Kept<T> { known: T | null; keep: (db: Database, answer: T) => void }

/** Looks the key up. The caller saves with `keep` in the transaction of the write, so there is never one without the other. */
function lookUp<T>(store: RecordStore, gate: Asking, key: string, request: unknown): Kept<T> {
  if (key.length === 0 || key.length > MAX_KEY_LENGTH) throw new AppError('invalidRequest', phrase('An idempotency key has 1 to {most} characters', { most: String(MAX_KEY_LENGTH) }));
  const owner = ownerOf(gate.actor);
  const hash = hashOf(gate, request);
  const row = prepared(store.db, 'SELECT request_hash, answer FROM idempotency_keys WHERE owner_id = ? AND key = ? AND created_at > ?').get(owner, key, oldest(store));
  if (row && row['request_hash'] !== hash) throw new AppError('idempotencyMismatch', 'This idempotency key was used for a different request');
  return {
    known: row ? JSON.parse(String(row['answer'])) as T : null,
    // Replaces a key that is too old and was not removed yet.
    keep: (db, answer) => { prepared(db, 'INSERT OR REPLACE INTO idempotency_keys (owner_id, key, request_hash, answer, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(owner, key, hash, JSON.stringify(answer), new Date(store.nowMs).toISOString()); },
  };
}

/**
 * Does a write once per key. The key is saved in the transaction of the write, so there is never one without the other; a refused write leaves none.
 * A repeat gets the IDs of the first time. The caller has checked that this person may still do such a write here.
 */
export function once(store: RecordStore, gate: Gate, { key, request }: OnceOnly, work: (alongside: Alongside) => Done): Done & { repeated: boolean } {
  if (key === undefined) return { ...work(() => {}), repeated: false };
  const { known, keep } = lookUp<Done>(store, gate, key, request);
  if (known) return { ...known, repeated: true };
  const done = work((written, stage) => {
    keep(stage.db, {
      ids: written.records.map((record) => record.id), created: 'created' in written ? written.created as Id<'record'>[] : [],
      ...('leftOut' in written ? { leftOut: written.leftOut as Id<'field'>[] } : {}),
    });
  });
  return { ...done, repeated: false };
}
/** Whether exactly this was done within the last day. For a form that is closed by now: whoever sent it in time gets the answer again. */
export function wasDone(store: RecordStore, gate: Asking, key: string, request: unknown): boolean {
  const row = prepared(store.db, 'SELECT request_hash FROM idempotency_keys WHERE owner_id = ? AND key = ? AND created_at > ?').get(ownerOf(gate.actor), key, oldest(store));
  return row?.['request_hash'] === hashOf(gate, request);
}
/** The same for work that is inside a transaction already. */
export function onceWithin<T>(store: RecordStore, gate: Asking, { key, request }: OnceOnly, work: () => T): { answer: T; repeated: boolean } {
  if (key === undefined) return { answer: work(), repeated: false };
  const { known, keep } = lookUp<T>(store, gate, key, request);
  if (known !== null) return { answer: known, repeated: true };
  const answer = work();
  keep(store.db, answer);
  return { answer, repeated: false };
}
/** The same for work that opens one transaction of its own. `madeIn` reads in it what was made. */
export function onceAlongside<T>(store: RecordStore, gate: Gate, { key, request }: OnceOnly, work: () => T, madeIn: (db: Database) => T): T {
  if (key === undefined) return work();
  const { known, keep } = lookUp<T>(store, gate, key, request);
  if (known !== null) return known;
  // The entry in the audit log goes this way too.
  const others = companionNow();
  return savedTogether({ save: () => { others?.save(); keep(store.db, madeIn(store.db)); }, committed: () => { others?.committed(); } }, work);
}
const hashOf = ({ door }: Asking, request: unknown): string => createHash('sha256').update(JSON.stringify([door ? doorQuery(door) : '', request])).digest('base64');
function ownerOf(actor: Actor): string {
  if (actor.kind === 'token') return actor.tokenId;
  if (actor.kind === 'user') return actor.userId;
  // All its visitors together, because nobody knows who they are. Their keys are random.
  if (actor.kind === 'formLink') return actor.formLinkId;
  throw new AppError('invalidRequest', 'An idempotency key needs a signed-in person or a token');
}
const oldest = (store: RecordStore): string => new Date(store.nowMs - KEPT_MS).toISOString();

/** Only for space: a key that is too old counts for nothing anyway. Call it about once an hour. */
export function removeOldKeys(store: RecordStore): void {
  prepared(store.db, 'DELETE FROM idempotency_keys WHERE created_at <= ?').run(oldest(store));
}
