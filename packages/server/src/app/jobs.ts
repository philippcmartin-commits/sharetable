import type { Id } from '@sharetable/shared';
import { cleanUp, currentSettings } from '../accounts/index.ts';
import { removeUnusedFiles } from '../data/attachments/cleanUp.ts';
import { recalculateByClock, recalculatePeople } from '../data/calculation/clock.ts';
import { forgetRemovedComments } from '../data/comments/cleanUp.ts';
import { removeOldExports } from '../data/exports/cleanUp.ts';
import { forgetSent } from '../data/automations/sent.ts';
import { removeOldMails } from '../data/mail/outbox.ts';
import { removeOldNotifications } from '../data/notifications/cleanUp.ts';
import { removeOldEvents } from '../data/records/oldEvents.ts';
import { removeOldKeys } from '../data/records/idempotency.ts';
import { liveBases } from '../data/structure/places.ts';
import { purgeTrash } from '../data/structure/purge.ts';
import type { Parts } from './wire.ts';

type Failed = (job: string, error: unknown) => void;

/** Removes what is over. In this order, because files go once the records that named them are gone. One that fails doesn't stop the others. */
export async function hourly({ accounts, store, files, exportFiles, automations, snapshots, backups, drafts, outgoing }: Parts, failed: Failed): Promise<void> {
  const { db, nowMs } = store;
  const { trashDays, historyDays, snapshotsKept, runHistoryDays } = currentSettings(accounts);
  const jobs: Record<string, () => unknown> = {
    accounts: () => cleanUp(accounts),
    comments: () => forgetRemovedComments(db, nowMs),
    notifications: () => { removeOldNotifications(db, nowMs); },
    mails: () => { removeOldMails(db, nowMs); forgetSent(db, nowMs); },
    idempotencyKeys: () => removeOldKeys(store),
    exports: () => removeOldExports({ store, files: exportFiles }),
    imports: () => drafts.removeOld(),
    packedBases: () => outgoing.removeOld(),
    snapshots: () => snapshots.daily(snapshotsKept),
    // Tables that no snapshot could be taken of stay a little longer.
    trash: async () => purgeTrash(db, nowMs, trashDays, await snapshots.beforePurge(snapshotsKept, trashDays)),
    oldSnapshots: () => backups.cleaning(() => snapshots.cleanUp(snapshotsKept)),
    history: () => removeOldEvents(db, nowMs, historyDays),
    automations: () => automations.hourly(runHistoryDays),
    attachments: () => backups.cleaning(() => removeUnusedFiles({ db, files, nowMs, keepDays: trashDays })),
  };
  for (const [name, job] of Object.entries(jobs)) {
    try { await job(); } catch (error) { failed(name, error); }
  }
}

const FIVE_MINUTES = 300_000;
/** To the next full five minutes, so a round starts right after midnight in every time zone. */
export const untilNextTick = (nowMs: number): number => FIVE_MINUTES - (nowMs % FIVE_MINUTES) + 50;

/**
 * Fields with NOW() and TODAY(), and formulas with the name of someone who has another one now. The first round for a base counts
 * everything as due: the server may have been off for days. If a round fails, the next one starts from the same moment again.
 */
type ClockParts = Pick<Parts, 'accounts' | 'store'> & { automations?: Pick<Parts['automations'], 'clockRound'>; syncs?: Pick<Parts['syncs'], 'tick'> };
export function clockRounds({ accounts, store, automations, syncs }: ClockParts, failed: Failed): () => Promise<void> {
  const done = new Map<Id<'base'>, { at: number; names: string }>();
  return async () => {
    const bases = liveBases(store.db);
    for (const id of done.keys()) if (!bases.includes(id)) done.delete(id);
    for (const id of bases) {
      const now = { at: store.nowMs, names: JSON.stringify(accounts.data.users.list().map((user) => [user.id, user.name])) };
      const last = done.get(id);
      try {
        await recalculateByClock(store, id, last?.at ?? 0, now.at);
        if (last?.names !== now.names) await recalculatePeople(store, id);
        done.set(id, now);
      } catch (error) { failed('clock', error); }
    }
    // After the formulas, whose new values can start something too.
    await automations?.clockRound();
    syncs?.tick();
  };
}
