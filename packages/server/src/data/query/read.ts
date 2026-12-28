import { READ_LIMITS } from '@sharetable/shared';
import type { Id, QueryAnswer, RecordAnswer, StoredRecord, WriteAnswer } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { RecordStore } from '../records/store.ts';
import { unknownTable } from '../records/request.ts';
import { unknownRecord } from '../records/update.ts';
import { apiRecord, mustHaveOwnNames } from './answer.ts';
import type { ReadBudget } from './budget.ts';
import type { Cursors } from './cursors.ts';
import { Eyes } from './eyes.ts';
import { moment } from './moment.ts';
import { fieldFinder, readableFields } from './fieldNames.ts';
import type { FindField } from './fieldNames.ts';
import { orderedIds } from './order.ts';
import { planOf, readableTable } from './plan.ts';
import type { QueryInput } from './plan.ts';
import { questionTurns } from './turns.ts';

/** Lives as long as the server. */
export interface Reads { store: RecordStore; cursors: Cursors; budget: ReadBudget }
const DEFAULT_PAGE = 100;

/** One page. The first one works out the whole order; every page checks each record again before it is sent. */
export async function queryRecords(reads: Reads, gate: Gate, tableId: Id<'table'>, input: QueryInput): Promise<QueryAnswer> {
  const { store, cursors, budget } = reads;
  budget.mustAllow(gate, tableId, 1);
  // Before anything is read: what changes from now on comes as a live message with a later time.
  const readAt = moment();
  const fresh = input.cursor === undefined ? await firstOrder(store, gate, tableId, input) : null;
  return store.read(tableId, (stage) => {
    const plan = planOf(stage, gate, tableId, input);
    if (input.namesInAnswer) mustHaveOwnNames(plan.columns);
    const place = fresh ? { ids: fresh.ids, position: 0, secret: null } : cursors.find(input.cursor ?? '', gate, plan.key);
    const size = Math.min(input.pageSize ?? DEFAULT_PAGE, budget.pageSize(gate, tableId, READ_LIMITS.pageWithExport));
    const eyes = new Eyes(stage, gate);
    const page: StoredRecord[] = [];
    let { position } = place;
    // Goes on to the next visible record, so that "there is more" is never said because of one that is hidden or gone.
    for (; position < place.ids.length; position += 1) {
      const record = stage.record(tableId, place.ids[position] as Id<'record'>);
      if (!record || !eyes.row(record)) continue;
      if (page.length === size) break;
      page.push(record);
    }
    budget.take(gate, tableId, page.length);
    const isLast = position >= place.ids.length;
    const secret = isLast ? null : place.secret ?? cursors.keep(gate, fresh?.key ?? plan.key, place.ids);
    return { records: page.map((record) => apiRecord(eyes, record, plan.columns, input.namesInAnswer)), cursor: secret && `${secret}.${position}`, readAt };
  });
}
async function firstOrder(store: RecordStore, gate: Gate, tableId: Id<'table'>, input: QueryInput): Promise<{ key: string; ids: Id<'record'>[] }> {
  const { stage, release } = store.look(tableId);
  try {
    const plan = planOf(stage, gate, tableId, input);
    if (input.namesInAnswer) mustHaveOwnNames(plan.columns);
    return { key: plan.key, ids: await orderedIds(new Eyes(stage, gate), plan, questionTurns(gate.actor)) };
  } finally { release(); }
}

/** One record with all fields the person can read. Hidden and missing answer the same. */
export function readRecord({ store, budget }: Reads, gate: Gate, tableId: Id<'table'>, recordId: Id<'record'>): RecordAnswer {
  budget.mustAllow(gate, tableId, 1);
  return store.read(tableId, (stage) => {
    const { table, access } = readableTable(stage, gate, tableId);
    const eyes = new Eyes(stage, gate);
    const record = visibleRow(eyes, table.id, recordId);
    budget.take(gate, tableId, 1);
    return { ...apiRecord(eyes, record, readableFields(table, access), false), readAt: moment() };
  });
}
export function visibleRow(eyes: Eyes, tableId: Id<'table'>, recordId: Id<'record'>): StoredRecord {
  const record = eyes.stage.record(tableId, recordId);
  if (!record || !eyes.row(record)) throw unknownRecord(['recordId']);
  return record;
}

/** Before a write: finds the fields it names, and refuses if its answer could not be given afterwards. */
export function prepareWrite({ store, budget }: Reads, gate: Gate, tableId: Id<'table'>, records: number, names: boolean): FindField {
  budget.mustAllow(gate, tableId, records);
  return store.read(tableId, (stage) => {
    const { table, access } = readableTable(stage, gate, tableId);
    if (names) mustHaveOwnNames(readableFields(table, access));
    return fieldFinder(table, access);
  });
}
/** The same for a write that creates. A token that only adds gets no answer that has to be read, so nothing counts as read. */
export function prepareCreate(reads: Reads, gate: Gate, tableId: Id<'table'>, records: number, names: boolean): FindField {
  const access = gate.table(tableId);
  if (!access.addsOnly) return prepareWrite(reads, gate, tableId, records, names);
  return reads.store.read(tableId, ({ schema }) => {
    const table = schema.tables.get(tableId);
    if (!table) throw unknownTable();
    return fieldFinder(table, access);
  });
}
/** The answer to a write: these records as the person sees them now. Those they can't see any more are left out. */
export function readWritten({ store, budget }: Reads, gate: Gate, tableId: Id<'table'>, ids: readonly Id<'record'>[], names: boolean): WriteAnswer {
  return store.read(tableId, (stage) => {
    const { table, access } = readableTable(stage, gate, tableId);
    const columns = readableFields(table, access);
    if (names) mustHaveOwnNames(columns);
    const eyes = new Eyes(stage, gate);
    const records = ids.flatMap((id) => stage.record(tableId, id) ?? []).filter((record) => eyes.row(record));
    budget.take(gate, tableId, records.length);
    return { records: records.map((record) => apiRecord(eyes, record, columns, names)), readAt: moment() };
  });
}
