import type { Id } from '@sharetable/shared';
import type { Room } from '../files/copies.ts';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { createOnceIn, updateAddingIn } from './adding.ts';
import type { AddingInput, CreateOnceInput } from './adding.ts';
import { createIn } from './create.ts';
import type { CreateInput } from './create.ts';
import { duplicateIn } from './duplicate.ts';
import type { Copies } from './duplicate.ts';
import { linkNewIn } from './linkNew.ts';
import type { LinkNewInput } from './linkNew.ts';
import { deleteIn, restoreIn } from './remove.ts';
import type { IdsInput } from './remove.ts';
import { refuseReadOnly, unknownTable } from './request.ts';
import type { RecordStore } from './store.ts';
import type { EmptiedLink } from './trash.ts';
import { updateIn } from './update.ts';
import type { UpdateInput } from './update.ts';
import { upsertIn } from './upsert.ts';
import type { UpsertInput } from './upsert.ts';

/** Only what every writer may know. The records themselves are read with the person's rights afterwards. */
interface WrittenRecord { id: Id<'record'>; revision: number }
export interface Written { records: WrittenRecord[] }
interface Duplicates extends Written, Omit<Copies, 'ids'> {}
interface Upserts extends Written { created: Id<'record'>[] }

/** Saves something of its own in the transaction of the write, for example that this request is done. */
export type Alongside<T extends Written = Written> = (written: T, stage: Stage) => void;

/** All of these change every record of the request or none. Field names are resolved to IDs before. */
export const createRecords = (store: RecordStore, gate: Gate, input: CreateInput, alongside?: Alongside): Written =>
  inBaseOf(store, gate, input.tableId, (stage) => createIn(stage, gate, input), (ids, stage) => ({ records: written(stage, input.tableId, ids) }), alongside);
export const updateRecords = (store: RecordStore, gate: Gate, input: UpdateInput, alongside?: Alongside): Written =>
  inBaseOf(store, gate, input.tableId, (stage) => updateIn(stage, gate, input), (ids, stage) => ({ records: written(stage, input.tableId, ids) }), alongside);
/** `inputOf` works out inside the transaction what is written, for example from the history. */
export const updateFrom = (store: RecordStore, gate: Gate, tableId: Id<'table'>, inputOf: (stage: Stage) => UpdateInput): Written =>
  inBaseOf(store, gate, tableId, (stage) => updateIn(stage, gate, inputOf(stage)), (ids, stage) => ({ records: written(stage, tableId, ids) }));
export const upsertRecords = (store: RecordStore, gate: Gate, input: UpsertInput, alongside?: Alongside<Upserts>): Upserts =>
  inBaseOf(store, gate, input.tableId, (stage) => upsertIn(stage, gate, input), ({ ids, created }, stage) => ({ records: written(stage, input.tableId, ids), created }), alongside);
/** For a step of an automation: writes some fields and adds to others. */
export const updateAdding = (store: RecordStore, gate: Gate, input: AddingInput, alongside?: Alongside): Written =>
  inBaseOf(store, gate, input.tableId, (stage) => updateAddingIn(stage, gate, input), (id, stage) => ({ records: written(stage, input.tableId, [id]) }), alongside);
/** For a step of an automation: a new record, or the one that has the same key. Search and creation are one transaction. */
export const createOnce = (store: RecordStore, gate: Gate, input: CreateOnceInput, alongside?: Alongside<Upserts>): Upserts =>
  inBaseOf(store, gate, input.tableId, (stage) => createOnceIn(stage, gate, input), ({ id, created }, stage) => ({ records: written(stage, input.tableId, [id]), created: created ? [id] : [] }), alongside);
/** `files`: what `linkNamed` has to do now that the copies are saved. */
export const duplicateRecords = (store: RecordStore, gate: Gate, input: IdsInput, room: Room, alongside?: Alongside<Duplicates>): Duplicates =>
  inBaseOf(store, gate, input.tableId, (stage) => duplicateIn(stage, gate, input, room), ({ ids, ...more }, stage) => ({ records: written(stage, input.tableId, ids), ...more }), alongside);
/** Answers with the record that has the link. `created`: those in the other table. */
export const linkNewRecords = (store: RecordStore, gate: Gate, input: LinkNewInput, alongside?: Alongside<Upserts>): Upserts =>
  inBaseOf(store, gate, input.tableId, (stage) => linkNewIn(stage, gate, input), ({ id, created }, stage) => ({ records: written(stage, input.tableId, [id]), created }), alongside);
export const deleteRecords = (store: RecordStore, gate: Gate, input: IdsInput, alongside?: Alongside): Written =>
  inBaseOf(store, gate, input.tableId, (stage) => deleteIn(stage, gate, input), (ids, stage) => ({ records: written(stage, input.tableId, ids) }), alongside);
/** `emptiedLinks`: links that stayed out because the other record is linked elsewhere by now. */
export const restoreRecords = (store: RecordStore, gate: Gate, input: IdsInput): Written & { emptiedLinks: EmptiedLink[] } =>
  inBaseOf(store, gate, input.tableId, (stage) => restoreIn(stage, gate, input), ({ ids, emptiedLinks }, stage) => ({ records: written(stage, input.tableId, ids), emptiedLinks }));

function inBaseOf<T, R extends Written>(store: RecordStore, gate: Gate, tableId: Id<'table'>, work: (stage: Stage) => T, finish: (value: T, stage: Stage) => R, alongside?: Alongside<R>): R {
  refuseReadOnly(gate);
  const baseId = store.memory.baseOf(tableId);
  if (!baseId) throw unknownTable();
  return store.transaction(baseId, gate.cause, work, (value, stage) => {
    const answer = finish(value, stage);
    alongside?.(answer, stage);
    return answer;
  });
}
const written = (stage: Stage, tableId: Id<'table'>, ids: readonly Id<'record'>[]): WrittenRecord[] =>
  ids.map((id) => ({ id, revision: (stage.change(id)?.after ?? stage.record(tableId, id))?.revision ?? 0 }));
