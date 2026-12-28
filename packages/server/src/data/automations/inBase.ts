import type { Id } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Linking } from '../memory/stage.ts';
import type { RecordStore } from '../records/store.ts';
import { apart } from './progress.ts';

/**
 * One transaction that reads a base and writes only rows of automations, never records. Not nestable, and nothing inside may wait.
 * `stage` is null while the base is in the trash. For a change that somebody asked for: its entry in the audit log is saved with it.
 */
export function inBase<T>(store: RecordStore, baseId: Id<'base'>, work: (stage: Linking | null) => T): T {
  const look = store.lookAtBase(baseId);
  try { return inTransaction(store.db, () => work(look?.stage ?? null)); } finally { look?.release(); }
}
/** The same for what the engine does by itself, even if a request set it off. */
export const inBaseAlone: typeof inBase = (store, baseId, work) => apart(() => inBase(store, baseId, work));
