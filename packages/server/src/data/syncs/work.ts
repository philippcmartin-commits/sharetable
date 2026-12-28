import { createHash } from 'node:crypto';
import type { Id, SyncReason } from '@sharetable/shared';
import { dayOf } from '../../time/zones.ts';
import type { Database } from '../../db/open.ts';
import { inTransaction } from '../../db/open.ts';
import { zonesIn } from '../calculation/plan.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';
import type { Comparison, Couple } from './compare.ts';
import { writeLog } from './log.ts';
import { forgetLooks, newestLook } from './looks.ts';
import type { Look } from './looks.ts';
import { conditionProblem } from './making.ts';
import { namesBasis } from './names/again.ts';
import { beginList } from './names/list.ts';
import type { Listing } from './names/list.ts';
import { tellLeft } from './news.ts';
import { pairedCopies, pairedSources, savePair } from './pairs.ts';
import { lacksOf, wishOf } from './rights.ts';
import type { Holder } from './rights.ts';
import { askComparison, endComparison, newestEvent, writeBasis, writeSeen } from './rows.ts';
import type { Sync } from './rows.ts';
import { basisOf } from './shapes.ts';

type SyncId = Id<'sync'>;
/** Why this sync can't work at the moment, apart from the rights of its keeper. `wait`: its copy is in the trash. */
function obstacle(store: RecordStore, { source, copy, conditions }: Sync): SyncReason | 'wait' | null {
  if (!store.memory.schema(copy.baseId)?.tables.has(copy.tableId)) return 'wait';
  const schema = store.memory.schema(source.baseId);
  if (!schema?.tables.has(source.tableId)) return 'sourceGone';
  return conditionProblem(schema, source.tableId, conditions) === null ? null : 'conditions';
}
/** The same with the rights of the keeper. */
export function whyNot(store: RecordStore, holderOf: (userId: Id<'user'>) => Holder, sync: Sync): SyncReason | 'wait' | null {
  return obstacle(store, sync) ?? (lacksOf(store, holderOf(sync.keeperId), wishOf(store, sync), true).length > 0 ? 'keeper' : null);
}

/** What the values rest on besides the records. true: it is different now, so all records will be compared. */
export function restsOnOther(store: RecordStore, sync: Sync): boolean {
  const schema = store.memory.schema(sync.source.baseId);
  if (!schema) return false;
  const basis = createHash('sha256').update(JSON.stringify([sync.conditions, basisFields(schema, sync), ...namesBasis(sync, schema, store.memory.schema(sync.copy.baseId))])).digest('base64url');
  const days = JSON.stringify(zonesIn(sync.conditions).map((zone) => dayOf(store.nowMs, zone)));
  if (basis === sync.basis && days === sync.days) return false;
  inTransaction(store.db, () => {
    writeBasis(store.db, sync.id, basis, days);
    // At the beginning everything is compared anyway.
    if (sync.basis !== null) askComparison(store.db, sync.id);
  });
  return true;
}
const basisFields = (schema: BaseSchema, { fields }: Sync): unknown[] => fields.map(({ slot, sourceId, how }) => { const field = schema.fields.get(sourceId); return [slot, how, field ? basisOf(schema, field, how) : null]; });

/** Until where the events (`seen`) and the notes in `sync_looks` (`waiting`) are part of a comparison. */
interface Compared { seen: number; waiting: number }
/** Every record there is on one of the two sides, once. What happened until now is part of it, so nobody has to look at that afterwards. */
export function beginComparison(store: RecordStore, sync: Sync): Compared & { looks: Pick<Look, 'side' | 'id'>[]; list: Listing | null } {
  const { db } = store;
  const [events, looks] = [newestEvent(db), newestLook(db)];
  const live = ({ tableId }: Sync['source']): Id<'record'>[] => prepared(db, 'SELECT id FROM records WHERE table_id = ? AND deleted_at IS NULL ORDER BY number').all(tableId).map((row) => row['id'] as Id<'record'>);
  const sources = live(sync.source);
  const here = new Set(sources);
  const paired = pairedCopies(db, sync.id);
  const all = [
    ...sources.map((id) => ({ side: 'source' as const, id })), ...pairedSources(db, sync.id).filter((id) => !here.has(id)).map((id) => ({ side: 'source' as const, id })),
    ...live(sync.copy).filter((id) => !paired.has(id)).map((id) => ({ side: 'copy' as const, id })),
  ];
  return { looks: all, seen: events, waiting: looks, list: beginList(db, sync) };
}
/** Not before: until then `OpenChanges` has to find what happened to records that were not compared yet, and a round where it came from. */
export function finishComparison(store: RecordStore, id: SyncId, { asked, seen, waiting }: Compared & { asked: number }): void {
  inTransaction(store.db, () => { writeSeen(store.db, id, seen); forgetLooks(store.db, id, waiting); endComparison(store.db, id, asked); writeLog(store.db, id, new Date(store.nowMs).toISOString(), [{ kind: 'compared' }]); });
}
export const countRecords = (db: Database, tableId: Id<'table'>): number => Number(prepared(db, 'SELECT count(*) AS count FROM records WHERE table_id = ? AND deleted_at IS NULL').get(tableId)?.['count']);
export const passOver = (db: Database, id: SyncId, seq: number): void => { inTransaction(db, () => { writeSeen(db, id, seq); }); };
export const lookedAt = (db: Database, id: SyncId, until: number): void => { inTransaction(db, () => { forgetLooks(db, id, until); }); };

/** Pairs that are equal by now without a change by the sync, or of which nothing is left in the copy. */
export function noteEqual(db: Database, syncId: SyncId, comparison: Comparison, couples: readonly Couple[]): void {
  const stale = couples.filter((couple) => comparison.isStale(couple));
  if (stale.length === 0) return;
  inTransaction(db, () => {
    for (const couple of stale) {
      const [source, copy, { pair }] = [comparison.sourceOf(couple), comparison.copyOf(couple), couple];
      if (pair) savePair(db, syncId, source && copy ? { ...pair, prints: comparison.printsNow(pair.prints, source, copy), gone: false } : { ...pair, gone: true });
    }
  });
}
/** One record that could not be saved on the other side. */
export function noteSkipped(store: RecordStore, id: SyncId, couple: Couple): void {
  inTransaction(store.db, () => { writeLog(store.db, id, new Date(store.nowMs).toISOString(), [{ kind: 'skipped', sourceId: couple.sourceId, copyId: couple.copyId }]); });
}
export function noteLeft(store: RecordStore, id: SyncId, by: Id<'user'> | null, couples: readonly Couple[]): void {
  inTransaction(store.db, () => {
    writeLog(store.db, id, new Date(store.nowMs).toISOString(), couples.map(({ sourceId, copyId }) => ({ kind: 'left', by, sourceId, copyId })));
    if (by) tellLeft(store, id, by, couples.length);
  });
}
