import type { Id } from '@sharetable/shared';
import type { Database } from '../../../db/open.ts';
import { inTransaction } from '../../../db/open.ts';
import { isByStranger } from '../../automations/sent.ts';
import type { BaseSchema } from '../../memory/schema.ts';
import { prepared } from '../../memory/statements.ts';
import { reverseOf } from '../../records/links.ts';
import type { RecordStore } from '../../records/store.ts';
import { writeLog } from '../log.ts';
import { eventsIn, nextEvents } from '../looks.ts';
import { decisive } from '../origins.ts';
import { writeNamesSeen } from '../rows.ts';
import type { Sync } from '../rows.ts';
import { partsOf } from './follow.ts';
import { askNames, isShared, keepName, knownName, tablesOf } from './list.ts';
import { nameKey } from './nameKey.ts';
import { removeRule, waitingIn } from './rows.ts';

/** What following rests on besides the records. It starts anew when a link comes back from the trash, or when another field names the records there. */
export function namesBasis(sync: Sync, source: BaseSchema, copy: BaseSchema | null): unknown[] {
  return copy ? sync.names.map((rule) => {
    const first = copy.fields.get(copy.tables.get(rule.tableId)?.primaryFieldId ?? '' as Id<'field'>);
    return [rule.fieldId, partsOf(sync, rule, source, copy) === 'wait', first && [first.id, first.type, first.options]];
  }) : [];
}

/** Links that can't follow any more are ordinary ones from now on, with all they have. true: there was one. */
export function endNames(store: RecordStore, sync: Sync): boolean {
  const [source, copy] = [store.memory.schema(sync.source.baseId), store.memory.schema(sync.copy.baseId)];
  const ended = source && copy ? sync.names.filter((rule) => partsOf(sync, rule, source, copy) === null) : [];
  if (ended.length === 0) return false;
  stopFollowing(store, sync, ended.map(({ fieldId }) => fieldId), null);
  return true;
}
/** `by` null: by itself. */
export function stopFollowing({ db, nowMs }: RecordStore, { id }: Sync, links: readonly Id<'field'>[], by: Id<'user'> | null): void {
  inTransaction(db, () => {
    for (const fieldId of links) removeRule(db, fieldId);
    writeLog(db, id, new Date(nowMs).toISOString(), links.map((fieldId) => ({ kind: 'namesEnded', by, fieldId })));
  });
}

/**
 * Reads what happened in the tables that names are linked to, before any name is looked for. Only names that changed are asked for again: the one before and the one
 * after. `most`: events looked at. `isAll`: there are no more at this moment. null: nothing happened.
 */
export function keepUp(store: RecordStore, sync: Sync, from: number, most: number): { until: number; isAll: boolean } | null {
  const { db } = store;
  const next = nextEvents(db, from, most);
  const events = next ? eventsIn(db, sync, tablesOf(sync), from, next.until) : [];
  const look = events.length > 0 ? store.lookAtBase(sync.copy.baseId) : null;
  if (!next || !look) return next;
  const { stage } = look;
  try {
    const tight = new Set(sync.names.filter(({ fieldId }) => { const link = stage.schema.fields.get(fieldId); return link?.type === 'link' && reverseOf(stage, link)?.options.single; }).map(({ tableId }) => tableId));
    inTransaction(db, () => {
      for (const [id, changes] of Map.groupBy(events, (event) => event.id)) {
        const { tableId } = changes[0]!;
        const causes = changes.map(({ cause }) => cause);
        const record = stage.record(tableId, id);
        const [before, now] = [knownName(db, sync.id, id) ?? '', record ? nameKey(stage, record) : ''];
        if (before !== now) keepName(db, sync.id, tableId, id, now);
        // Where several had the name and still do, nothing is linked, as before.
        const names = before === now ? [] : [...(isShared(db, sync.id, tableId, before, 2) ? [] : [before]), ...(isShared(db, sync.id, tableId, now, 3) ? [] : [now])];
        // One that takes a single link can have lost it, and is free for the next one.
        const targets = tight.has(tableId) ? [id] : [];
        askNames(db, sync.id, tableId, { names, targets }, { ...decisive(causes, sync.id)!, ...(causes.some((cause) => isByStranger(db, cause)) ? { byStranger: true } : {}) });
      }
      writeNamesSeen(db, sync.id, next.until);
    });
    return next;
  } finally { look.release(); }
}

/** The records of the copy behind those names, at most `most` of them. true: there were some to ask, so there can be more. */
export function askRecords({ db }: RecordStore, sync: Sync, most: number): boolean {
  return inTransaction(db, () => {
    let left = most;
    while (left > 0) {
      const row = prepared(db, 'SELECT * FROM sync_names_again WHERE sync_id = ? ORDER BY seq LIMIT 1').get(sync.id);
      if (!row) break;
      const asked = { name: row['name'] as string | null, targetId: row['target_id'] as Id<'record'> | null };
      let at = { link: String(row['at_link']), source: String(row['at_source']), record: String(row['at_record']) };
      // `names` is in the order of the links.
      const links = sync.names.filter(({ tableId, fieldId }) => tableId === row['table_id'] && fieldId >= at.link);
      let isDone = true;
      for (const { fieldId } of links) {
        if (left <= 0) { isDone = false; break; }
        if (fieldId !== at.link) at = { link: fieldId, source: '', record: '' };
        const found = waitingIn(db, fieldId, asked, at, left);
        for (const { source, record } of found) { askOnce(db, sync.id, record, String(row['cause'])); at = { link: fieldId, source, record }; }
        // A name that nobody has costs something as well.
        left -= found.length + 1;
        if (found.length > 0 && left < 0) { isDone = false; break; }
      }
      if (isDone) prepared(db, 'DELETE FROM sync_names_again WHERE seq = ?').run(row['seq']!);
      else prepared(db, 'UPDATE sync_names_again SET at_link = ?, at_source = ?, at_record = ? WHERE seq = ?').run(at.link, at.source, at.record, row['seq']!);
    }
    return left < most;
  });
}
/** Many links of one record can ask for it at the same moment. */
function askOnce(db: Database, syncId: Id<'sync'>, id: Id<'record'>, cause: string): void {
  prepared(db, `INSERT INTO sync_looks (sync_id, side, record_id, cause) SELECT ?1, 'copy', ?2, ?3
    WHERE NOT EXISTS (SELECT 1 FROM sync_looks WHERE sync_id = ?1 AND record_id = ?2 AND side = 'copy' AND cause = ?3)`).run(syncId, id, cause);
}
