import type { RunSettings } from '@sharetable/shared';
import { enqueue } from '../../data/automations/queue.ts';
import type { LiveAutomation } from '../../data/automations/rows.ts';
import { due, earliest, forget, later, saveStart, setNext } from '../../data/automations/schedules.ts';
import type { Due } from '../../data/automations/schedules.ts';
import type { RecordStore } from '../../data/records/store.ts';
import { lastTime, nextTime } from './times.ts';

type Database = RecordStore['db'];
/** Up to here a run is on time. A busy computer or a slow timer doesn't count as missed. */
const ON_TIME_MS = 120_000;
/** A timer stands still while the computer sleeps, so nobody waits longer than this. */
const LONGEST_WAIT_MS = 60_000;
const WAIT_AFTER_FAULT_MS = 1000;

/**
 * Adds the runs whose time has come. Call it at the start, whenever `untilNext` is over, and right before a running automation is published
 * again, because `prepareSchedule` only looks forward. Opens its own transactions. A fault with one automation doesn't hold up the others.
 * true: there is something new in the queue.
 */
export function scheduleRound(store: Pick<RecordStore, 'db' | 'nowMs'>, limits: RunSettings, onFault: (error: unknown) => void): boolean {
  const { db, nowMs } = store;
  let hasQueued = false;
  for (const one of due(db, nowMs)) {
    try {
      let isQueued = false;
      saveStart(db, () => { isQueued = start(db, nowMs, limits, one); });
      hasQueued ||= isQueued;
    } catch (error) { onFault(error); }
  }
  return hasQueued;
}

/**
 * After a sleep there is one late run for everything up to now, also for a time that has just come. If missed ones are skipped, they become one
 * entry, and times that are still on time run as usual.
 */
function start(db: Database, nowMs: number, limits: RunSettings, { automationId, plannedMs, version, trigger, isOn, isBaseInTrash }: Due): boolean {
  if (!isOn || trigger.type !== 'schedule') { forget(db, automationId); return false; }
  const { schedule, missed } = trigger;
  // Nothing was missed there: a base that comes back goes on with its next time.
  if (isBaseInTrash) { setNext(db, automationId, nextTime(schedule, nowMs)); return false; }
  let isQueued = false;
  let next: number | null = plannedMs;
  while (next !== null && next <= nowMs) {
    const isMissed = nowMs - next > ON_TIME_MS;
    const planned: number = isMissed ? lastTime(schedule, next, missed === 'skip' ? nowMs - ON_TIME_MS - 1 : nowMs) : next;
    next = nextTime(schedule, planned);
    const plannedFor = new Date(planned).toISOString();
    const run = enqueue(db, nowMs, limits, {
      automationId, version, startKey: `planned:${plannedFor}`, cause: { userId: null, via: 'system' },
      trigger: { schedule: { plannedFor, startedAt: new Date(nowMs).toISOString(), next: next === null ? null : new Date(next).toISOString() } },
      ...(isMissed ? { missed: missed === 'skip' ? 'skip' : 'runLate' } : {}),
    });
    isQueued ||= run?.status === 'queued';
  }
  setNext(db, automationId, next);
  return isQueued;
}

/**
 * The clock of the computer may have been far ahead for a while. What was planned then would stay silent until that day, so it is planned
 * again. Nothing runs twice, because each planned time starts only once. Call it at the start and every hour.
 */
export function planAgain({ db, nowMs }: Pick<RecordStore, 'db' | 'nowMs'>): void {
  saveStart(db, () => {
    for (const { automationId, plannedMs, trigger } of later(db, nowMs)) {
      const next = trigger.type === 'schedule' ? nextTime(trigger.schedule, nowMs) : null;
      if (next !== null && next < plannedMs) setNext(db, automationId, next);
    }
  });
}

/** Milliseconds until the next round. What is due right after a round had a fault, and is tried again a little later. */
export function untilNext(db: Database, nowMs: number): number {
  const next = earliest(db);
  if (next === null) return LONGEST_WAIT_MS;
  return next <= nowMs ? WAIT_AFTER_FAULT_MS : Math.min(next - nowMs, LONGEST_WAIT_MS);
}

/**
 * After switching on or publishing, inside that transaction: only times from now on count. With another trigger the old times are forgotten.
 * Switching off and deleting call `forget` instead.
 */
export function prepareSchedule(db: Database, { id, definition: { trigger } }: Pick<LiveAutomation, 'id' | 'definition'>, nowMs: number): void {
  if (trigger.type === 'schedule') setNext(db, id, nextTime(trigger.schedule, nowMs)); else forget(db, id);
}
