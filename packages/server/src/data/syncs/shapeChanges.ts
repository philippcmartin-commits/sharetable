import type { Field, Id, SyncHow } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import { cellOf, isEmptyCell } from '../cells/context.ts';
import { sideOf } from '../memory/linkRows.ts';
import type { BaseSchema, LinkField } from '../memory/schema.ts';
import type { Reading } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { clearCells, dropLinks, writeCells } from '../structure/convert.ts';
import { freshSchema, insertField, writeField } from '../structure/fields.ts';
import { freeName } from '../structure/request.ts';
import { writeLog } from './log.ts';
import { changeOf, targetOf } from './nextShapes.ts';
import type { Change } from './nextShapes.ts';
import { OpenChanges } from './openChanges.ts';
import { pairOfCopy, printOf, savePair } from './pairs.ts';
import type { Pair } from './pairs.ts';
import { askComparison, insertSyncField, readSync, releaseField, syncsBeside, workingBeside, writeHow, writeOptions } from './rows.ts';
import type { Sync, SyncField } from './rows.ts';
import { plainCell, shapeOf } from './shapes.ts';

/**
 * Brings type and options of the synced fields to those of the source, also in the syncs beside this one: a link becomes one here as soon as its table is synced too.
 * One that rests is left alone, this one too: it is settled when it goes on. Whoever calls has let those rest that can't work any more.
 * Inside a structure change of the base of the copy, which `before` shows as it was. Answers the tables whose cells are different now. New links are empty at first,
 * and a comparison fills them.
 */
export function settleShapes(db: Database, id: Id<'sync'>, source: Reading, before: Reading | null, now: string): Id<'table'>[] {
  const rewritten = new Set<Id<'table'>>();
  const own = readSync(db, id);
  if (!own) return [];
  for (const { id: syncId } of workingBeside(db, own)) {
    for (const { slot } of readSync(db, syncId)?.fields ?? []) {
      // One change can lead to another: names become links, and then two links one.
      for (let round = 0; round < 3; round += 1) {
        const sync = readSync(db, syncId);
        const field = sync?.fields.find((one) => one.slot === slot);
        const schema = freshSchema(db, own.copy.baseId);
        const change = sync && field && changeOf(field, source.schema, schema, workingBeside(db, sync));
        if (!change) break;
        for (const table of apply({ db, sync, field, source, before, schema, now }, change)) rewritten.add(table);
      }
      const field = readSync(db, syncId)?.fields.find((one) => one.slot === slot);
      const from = field && source.schema.fields.get(field.sourceId);
      if (from) writeOptions(db, syncId, slot, from);
    }
  }
  return [...rewritten];
}

interface Work { db: Database; sync: Sync; field: SyncField; source: Reading; before: Reading | null; schema: BaseSchema; now: string }
function apply(work: Work, change: Change): Id<'table'>[] {
  const { db, sync, field, source, schema, now } = work;
  const ids = { sourceFieldId: field.sourceId, fieldId: field.copyId };
  const [from, to] = [source.schema.fields.get(field.sourceId), schema.fields.get(field.copyId)];
  if (change.do === 'release' || !from || !to) {
    releaseField(db, sync.id, field.slot);
    writeLog(db, sync.id, now, [{ kind: 'released', ...ids }]);
    return [];
  }
  const settle = (how: SyncHow, next: Field): void => { writeHow(db, sync.id, field.slot, how); writeField(db, next); };
  if (change.do === 'single') { settle('link', { ...to, options: { ...to.options, single: change.single } } as Field); return []; }
  if (change.do === 'link') {
    loseAll(work, from, to);
    const others = to.type === 'link' ? letGo(db, to, schema) : [];
    clearCells(db, to.tableId, to.id);
    settle('link', { ...to, type: 'link', options: { tableId: change.target.copy.tableId, reverseFieldId: null, side: 'from', single: (from as LinkField).options.single } });
    forgetPrints(db, sync.id, field.slot);
    askComparison(db, sync.id);
    return [to.tableId, ...others];
  }
  if (change.do === 'pair') {
    const { other, target } = change;
    // One that was just added has no links yet. Then the other one keeps its own.
    if (other.type === 'link' && other.options.reverseFieldId === null && !hasLinks(db, to as LinkField)) return pairUp(work, other, { sync, field, copy: to });
    const synced = target.fields.find((one) => one.copyId === other.id);
    return synced ? pairUp(work, to as LinkField, { sync: target, field: synced, copy: other }) : [];
  }
  writeLog(db, sync.id, now, [{ kind: 'followed', ...ids }]);
  const next = { ...to, type: change.shape.type, options: change.shape.options } as Field;
  settle(change.shape.how, next);
  if (!change.anew) return [];
  writeColumn(work, from, to, next, change.shape.how);
  return [to.tableId, ...(to.type === 'link' ? letGo(db, to, schema) : [])];
}
const hasLinks = (db: Database, field: LinkField): boolean => prepared(db, 'SELECT 1 FROM links WHERE link_field_id = ? LIMIT 1').get(sideOf(field).owner) !== undefined;

/** The first keeps its rows, and the other one reads them from now on. */
function pairUp(work: Work, first: LinkField, { sync: target, field: synced, copy: other }: { sync: Sync; field: SyncField; copy: Field }): Id<'table'>[] {
  const { db, source } = work;
  const from = source.schema.fields.get(synced.sourceId);
  if (from) loseAll({ ...work, sync: target, field: synced }, from, other);
  if (other.type === 'link') dropLinks(db, other); else clearCells(db, other.tableId, other.id);
  writeHow(db, target.id, synced.slot, 'link');
  writeField(db, { ...other, type: 'link', options: { tableId: first.tableId, reverseFieldId: first.id, side: 'to', single: from?.type === 'link' && from.options.single } });
  writeField(db, { ...first, options: { ...first.options, reverseFieldId: other.id } });
  forgetPrints(db, target.id, synced.slot);
  askComparison(db, target.id);
  return [first.tableId, other.tableId];
}
/** This field is no link any more. The one at its other end keeps its links, as one without another end: it can belong to a sync that rests, or to nobody. */
function letGo(db: Database, field: LinkField, schema: BaseSchema): Id<'table'>[] {
  const other = field.options.reverseFieldId ? schema.fields.get(field.options.reverseFieldId) : undefined;
  if (other?.type !== 'link') { if (field.options.side === 'from') dropLinks(db, field); return []; }
  if (field.options.side === 'from') {
    prepared(db, `UPDATE links SET link_field_id = ?1, from_record_id = to_record_id, to_record_id = from_record_id, from_position = to_position, to_position = from_position
      WHERE link_field_id = ?2`).run(other.id, field.id);
  }
  writeField(db, { ...other, options: { ...other.options, reverseFieldId: null, side: 'from' } });
  return [other.tableId];
}
/** Without one, a field counts as empty the last time, so what the source has goes into the copy. */
function forgetPrints(db: Database, syncId: Id<'sync'>, slot: number): void {
  prepared(db, `UPDATE sync_pairs SET prints = json_remove(prints, '$."' || ?1 || '"') WHERE sync_id = ?2`).run(slot, syncId);
}

function* pairsOf(db: Database, id: Id<'sync'>): Generator<Pair> {
  for (const row of prepared(db, 'SELECT copy_id FROM sync_pairs WHERE sync_id = ?').all(id)) { const pair = pairOfCopy(db, id, row['copy_id'] as Id<'record'>); if (pair) yield pair; }
}
/** The values go and come back as the source has them, so what people changed here and the source doesn't have yet is lost. */
function loseAll({ db, sync, field, source, before, now }: Work, from: Field, to: Field): void {
  const open = new OpenChanges({ db, sync, field, source, copy: before, from, to, now });
  for (const pair of pairsOf(db, sync.id)) { const found = open.of(pair); if (found) open.lose(pair, found, null); }
}
/**
 * All values of a field from the source at once, as when a field gets another type: nobody edited these records. What people changed in the copy and the source
 * doesn't have yet stays, as a value of the new type, and the comparison that follows brings it there.
 */
function writeColumn({ db, sync, field, source, before, now }: Work, from: Field, was: Field, to: Field, how: SyncHow): void {
  const open = new OpenChanges({ db, sync, field, source, copy: before, from, to: was, now });
  clearCells(db, to.tableId, to.id);
  const cells = new Map<Id<'record'>, ReturnType<typeof plainCell>>();
  for (const pair of pairsOf(db, sync.id)) {
    // What the sync took out of the copy is none of its business any more.
    const record = pair.gone ? undefined : source.record(sync.source.tableId, pair.sourceId);
    const cell = record ? (how === 'same' ? cellOf(record, from) : plainCell(from, to, cellOf(record, from), source.context)) : null;
    const changed = record ? open.of(pair) : null;
    const kept = changed && how === 'same' ? open.carried(pair, changed, to) : undefined;
    if (changed && kept === undefined) open.lose(pair, changed, { now: to, value: cell });
    const value = kept === undefined ? cell : kept;
    if (value !== null) cells.set(pair.copyId, value);
    savePair(db, sync.id, { ...pair, prints: { ...pair.prints, [field.slot]: isEmptyCell(cell) ? '' : printOf(JSON.stringify(cell)) } });
  }
  writeCells(db, to.id, cells);
}

/** New fields at the end of the copy. Links begin on their own; `settleShapes` afterwards finds their other end. The answer has the IDs in the copy. */
export function addSyncFields(db: Database, id: Id<'sync'>, source: BaseSchema, chosen: readonly { fieldId: Id<'field'>; goesBack: boolean; newId: Id<'field'>; mustName: boolean; zone: SyncField['zone'] }[], now: string): void {
  const sync = readSync(db, id);
  if (!sync) return;
  const syncs = syncsBeside(db, sync).filter((one) => one.id === id || one.reason === null);
  const { tableId } = sync.copy;
  for (const { fieldId, goesBack, newId, mustName, zone } of chosen) {
    const from = source.fields.get(fieldId);
    if (!from) continue;
    const target = from.type === 'link' && !mustName ? targetOf(syncs, freshSchema(db, sync.copy.baseId), from, undefined) : undefined;
    const shape = shapeOf(source, from, { mustName, asLink: target !== undefined, zone });
    if (!shape) continue;
    const options = target && from.type === 'link' ? { tableId: target.copy.tableId, reverseFieldId: null, side: 'from', single: from.options.single } : shape.options;
    insertField(db, { id: newId, tableId, name: freeName(db, 'fields', tableId, from.name), description: '', type: shape.type, options } as Field, now);
    insertSyncField(db, id, { sourceId: fieldId, copyId: newId, how: shape.how, wantsBack: goesBack, zone });
  }
}
