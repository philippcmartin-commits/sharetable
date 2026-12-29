import type { Cause, Id } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import { isByStranger } from '../automations/sent.ts';
import { prepared } from '../memory/statements.ts';
import type { Couple } from './compare.ts';

/** Of changes, as far as it matters on the other side: who made them, the chain of automations they belong to, and through how many syncs they came with this one. */
export interface Origin extends Pick<Cause, 'userId' | 'automation' | 'byStranger'> { passes: number }

const isOwn = (syncId: Id<'sync'>) => ({ sync }: Cause): boolean => sync?.syncId === syncId;
/** Those written before syncs were counted came through one. */
const passesOf = ({ sync }: Cause): number => (sync ? sync.passes ?? 1 : 0);
/** What the sync wrote itself only counts if nobody else did anything. Otherwise a record that people change quickly would seem to come from further away each time. */
function othersIn(causes: readonly Cause[], syncId: Id<'sync'>): readonly Cause[] {
  const others = causes.filter((cause) => !isOwn(syncId)(cause));
  return others.length > 0 ? others : causes;
}

/** Of several changes the last one counts, unless another one stands further back in a chain of automations: the limit against loops counts those. */
export function decisive(causes: readonly Cause[], syncId: Id<'sync'>): Cause | undefined {
  return othersIn(causes, syncId).reduce<Cause | undefined>((before, one) => (before && (before.automation?.depth ?? 0) > (one.automation?.depth ?? 0) ? before : one), undefined);
}
/**
 * What the work for one record is counted as. In a circle every change comes from one before it, so the one that came the shortest way counts higher each time
 * as well. Anything new begins at the start again, so many changes at once are never taken for a circle.
 */
export function originOf(db: Database, syncId: Id<'sync'>, causes: readonly Cause[], couple: Pick<Couple, 'sourceId' | 'pair'>): Origin {
  const cause = decisive(causes, syncId);
  const isNobodys = !cause || (cause.userId === null && !cause.automation);
  const mark = isNobodys && isStrangersRecord(db, couple) ? { byStranger: true as const } : {};
  if (!cause) return { userId: null, passes: 1, ...mark };
  const told = othersIn(causes, syncId);
  const passes = Math.min(...told.map(passesOf)) + (isOwn(syncId)(cause) ? 0 : 1);
  return { userId: cause.userId, passes, ...(cause.automation ? { automation: cause.automation } : {}), ...(told.some((one) => isByStranger(db, one)) ? { byStranger: true } : mark) };
}
/** One that only gets into the copy now, because time went by or somebody chose other conditions, and that a stranger wrote or changed. */
function isStrangersRecord(db: Database, { sourceId, pair }: Pick<Couple, 'sourceId' | 'pair'>): boolean {
  if (!sourceId) return false;
  if (prepared(db, "SELECT 1 FROM events WHERE record_id = ? AND json_extract(cause, '$.via') = 'link' LIMIT 1").get(sourceId)) return true;
  if (pair) return false;
  const made = prepared(db, "SELECT cause FROM events WHERE record_id = ? AND kind = 'recordCreated' ORDER BY seq LIMIT 1").get(sourceId);
  return made !== undefined && isByStranger(db, JSON.parse(String(made['cause'])) as Cause);
}
