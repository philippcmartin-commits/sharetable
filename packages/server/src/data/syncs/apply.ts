import type { Cause, Id, StoredRecord } from '@sharetable/shared';
import { Room } from '../files/copies.ts';
import type { FileParts } from '../files/copies.ts';
import { defaultCell } from '../records/defaults.ts';
import { emptyRecord } from '../records/create.ts';
import { setLinks } from '../records/links.ts';
import type { RecordStore } from '../records/store.ts';
import { readTrashed, restoreRecords, trashRecords } from '../records/trash.ts';
import type { Stage } from '../memory/stage.ts';
import { Comparison, coupleOf } from './compare.ts';
import type { Couple, Step } from './compare.ts';
import { filesFor } from './files.ts';
import { writeLog } from './log.ts';
import type { LogLine } from './log.ts';
import { askLooks } from './looks.ts';
import { pairOfSource, printOf, removePair, savePair } from './pairs.ts';
import type { Pair } from './pairs.ts';
import { workingBeside } from './rows.ts';
import type { Side, Sync } from './rows.ts';
import { mergedLinks } from './values.ts';
import type { Column } from './values.ts';

type RecordId = Id<'record'>;
interface ApplyParts { store: RecordStore; files: FileParts }
interface Work { stage: Stage; side: Side; comparison: Comparison; sync: Sync; room: Room; lines: LogLine[] }
interface Todo { couple: Couple; step: Step }

/**
 * Brings one side to what the comparison says, in one transaction with the notes about it: whatever breaks this off, both or neither are saved. It compares
 * again inside, so it does what is right at this moment. Rights and limits are not asked here; the round has done that.
 * `left`: records that only this step took out of the copy although they are still in the source.
 */
export function bring({ store, files }: ApplyParts, sync: Sync, side: Side, couples: readonly Couple[], cause: Cause): { left: Couple[] } {
  const [mine, other] = side === 'source' ? [sync.source, sync.copy] : [sync.copy, sync.source];
  const look = store.lookAtBase(other.baseId);
  if (!look) return { left: [] };
  try {
    return store.transaction(mine.baseId, cause, (stage) => {
      const comparison = side === 'source' ? new Comparison(sync, stage, look.stage) : new Comparison(sync, look.stage, stage);
      const work: Work = { stage, side, comparison, sync, room: new Room(stage.db, files), lines: [] };
      const todo = couples.flatMap((one) => {
        const couple = one.sourceId ? coupleOf(stage.db, sync, 'source', one.sourceId) : coupleOf(stage.db, sync, 'copy', one.copyId!);
        const step = side === 'source' ? comparison.toSource(couple) : comparison.toCopy(couple);
        return step ? [{ couple, step }] : [];
      });
      const back = comeAndGo(work, todo, cause.userId);
      // Not before all of them are there, because they can link to each other.
      for (const { sourceId, isNew } of back) fill(work, sourceId, isNew);
      if (back.some(({ isBack }) => isBack)) askOthers(work, look.stage, back.filter(({ isBack }) => isBack).map(({ sourceId }) => sourceId), cause);
      const left = todo.filter(({ couple, step }) => side === 'copy' && step.do === 'trash' && comparison.sourceOf(couple) !== undefined).map(({ couple }) => couple);
      return { left, lines: work.lines };
    }, ({ left, lines }, stage) => { writeLog(stage.db, sync.id, stage.now, lines); return { left }; });
  } finally { look.release(); }
}

interface Present { sourceId: RecordId; /** It wasn't on this side before. */ isNew: boolean; /** There is a pair again, or for the first time. */ isBack: boolean }
/** Makes, removes and brings back whole records. The answer names those whose fields come next. */
function comeAndGo({ stage, side, sync }: Work, todo: readonly Todo[], by: Id<'user'> | null): Present[] {
  const table = stage.schema.tables.get((side === 'source' ? sync.source : sync.copy).tableId);
  if (!table) return [];
  const idOf = ({ sourceId, copyId }: Couple): RecordId => (side === 'source' ? sourceId : copyId)!;
  const doing = (what: Step['do']): Todo[] => todo.filter(({ step }) => step.do === what);
  const present: Present[] = [];
  for (const { couple } of doing('create')) {
    const record = emptyRecord(stage, table.id, by);
    // What the sync doesn't fill begins as in every new record.
    const filled = side === 'copy' ? new Set(sync.fields.map((field) => field.copyId)) : new Set<Id<'field'>>();
    for (const field of table.fields) {
      const cell = filled.has(field.id) ? null : defaultCell(stage, field, stage.schema.defaults.get(field.id), by);
      if (cell !== null) stage.setCell(table.id, record.id, field.id, cell, true);
    }
    const pair: Pair = { sourceId: side === 'source' ? record.id : couple.sourceId!, copyId: side === 'source' ? couple.copyId! : record.id, prints: {}, gone: false };
    // The record it had in the source is gone for good.
    if (couple.pair) removePair(stage.db, sync.id, couple.pair.sourceId);
    savePair(stage.db, sync.id, pair);
    present.push({ sourceId: pair.sourceId, isNew: true, isBack: true });
  }
  const back = doing('restore').map(({ couple }) => couple);
  if (back.length > 0) restoreRecords(stage, table, readTrashed(stage, table, back.map(idOf)));
  const gone = doing('trash').map(({ couple }) => couple);
  if (gone.length > 0) trashRecords(stage, table, gone.map(idOf));
  for (const { pair } of gone) if (pair) savePair(stage.db, sync.id, { ...pair, gone: true });
  for (const { pair } of back) if (pair) { savePair(stage.db, sync.id, { ...pair, gone: false }); present.push({ sourceId: pair.sourceId, isNew: false, isBack: true }); }
  for (const { couple } of doing('fields')) present.push({ sourceId: couple.sourceId!, isNew: false, isBack: couple.pair?.gone ?? false });
  return present;
}

/** The fields of a record that is on both sides now, and its fingerprints. */
function fill(work: Work, sourceId: RecordId, isNew: boolean): void {
  const { stage, side, comparison, sync } = work;
  const couple = coupleOf(stage.db, sync, 'source', sourceId);
  const { pair } = couple;
  const [source, copy] = [comparison.sourceOf(couple), comparison.copyOf(couple)];
  if (!pair || !source || !copy) return;
  if (side === 'source') {
    const columns = isNew ? comparison.values.columns.filter((column) => column.field.goesBack && comparison.values.ofCopy(copy, column) !== '') : comparison.toSource(couple)?.fields ?? [];
    for (const column of columns) toSource(work, column, source, copy);
    const prints = comparison.printsNow(pair.prints, comparison.sourceOf(couple)!, copy);
    // What the new record begins with in the source, and nobody has filled in here, is news for the copy and no conflict.
    if (isNew) for (const column of comparison.values.columns) prints[column.field.slot] = printOf(comparison.values.ofCopy(copy, column));
    savePair(stage.db, sync.id, { ...pair, prints });
    return;
  }
  for (const column of comparison.differing(pair, source, copy)) {
    if (comparison.isConflict(pair, source, copy, column)) work.lines.push({ kind: 'conflict', sourceId, copyId: copy.id, sourceFieldId: column.source.id, fieldId: column.copy.id });
    toCopy(work, column, source, copy);
  }
  savePair(stage.db, sync.id, { ...pair, prints: comparison.printsNow(pair.prints, source, comparison.copyOf(couple)!) });
}

function toSource({ stage, comparison: { values }, room }: Work, column: Column, source: StoredRecord, copy: StoredRecord): void {
  const { source: to, copy: from } = column;
  const now = source.cells[to.id] ?? null;
  if (column.field.how === 'link' && to.type === 'link') {
    const known = new Set(values.linksOfSource(column, now).map((pair) => pair.sourceId));
    setLinks(stage, to, source.id, mergedLinks(to, (now ?? []) as RecordId[], known, values.linksOfCopy(column, copy.cells[from.id] ?? null).map((pair) => pair.sourceId)));
  } else if (column.field.how === 'files') {
    stage.setCell(to.tableId, source.id, to.id, filesFor(stage.db, room, { recordId: source.id, fieldId: to.id }, filesIn(copy, from.id), filesIn(source, to.id), (id) => values.fileText(id)), true);
  } else stage.setCell(to.tableId, source.id, to.id, copy.cells[from.id] ?? null, true);
}
function toCopy({ stage, comparison: { values }, room }: Work, column: Column, source: StoredRecord, copy: StoredRecord): void {
  const { source: from, copy: to } = column;
  const now = copy.cells[to.id] ?? null;
  if (column.field.how === 'link' && to.type === 'link') {
    const known = new Set(values.linksOfCopy(column, now).map((pair) => pair.copyId));
    setLinks(stage, to, copy.id, mergedLinks(to, (now ?? []) as RecordId[], known, values.linksOfSource(column, source.cells[from.id] ?? null).map((pair) => pair.copyId)));
  } else if (column.field.how === 'files') {
    stage.setCell(to.tableId, copy.id, to.id, filesFor(stage.db, room, { recordId: copy.id, fieldId: to.id }, filesIn(source, from.id), filesIn(copy, to.id), (id) => values.fileText(id)), true);
  } else stage.setCell(to.tableId, copy.id, to.id, values.cellForCopy(source, column), true);
}
const filesIn = (record: StoredRecord, id: Id<'field'>): readonly Id<'attachment'>[] => (record.cells[id] ?? []) as Id<'attachment'>[];

/** Links to a record that was missing on one side until now had to wait. The syncs they belong to look at them again. */
function askOthers({ stage, side, sync }: Work, other: Pick<Stage, 'schema' | 'linking'>, sources: readonly RecordId[], cause: Cause): void {
  const [source, copy] = side === 'source' ? [stage, other] : [other, stage];
  const copies = sources.flatMap((id) => pairOfSource(stage.db, sync.id, id)?.copyId ?? []);
  // One that rests compares everything when it goes on.
  for (const one of workingBeside(stage.db, sync)) {
    for (const field of one.fields) {
      if (field.how !== 'link') continue;
      const [from, to] = [source.schema.fields.get(field.sourceId), copy.schema.fields.get(field.copyId)];
      if (from?.type === 'link' && from.options.tableId === sync.source.tableId) askLooks(stage.db, one.id, 'source', source.linking(from, sources), cause);
      if (to?.type === 'link' && to.options.tableId === sync.copy.tableId) askLooks(stage.db, one.id, 'copy', copy.linking(to, copies), cause);
    }
  }
}
