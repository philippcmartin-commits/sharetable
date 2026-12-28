import type { Id, StoredRecord } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { refuseReadOnly, unknownTable } from './request.ts';
import { Sight } from './sight.ts';
import type { RecordStore } from './store.ts';
import { unknownRecord } from './update.ts';

/** For what hangs on a record without being a cell: comments and the files themselves. Reads with the rights of the gate; out of reach and missing answer the same. */
export function readAttached<T>(store: RecordStore, gate: Gate, place: { tableId: Id<'table'>; recordId: Id<'record'> }, work: (stage: Pick<Stage, 'db' | 'schema'>, record: StoredRecord, sight: Sight) => T): T {
  if (gate.table(place.tableId).permissions.size === 0) throw unknownTable();
  return store.read(place.tableId, (stage) => {
    const sight = new Sight(stage, gate);
    const record = stage.record(place.tableId, place.recordId);
    if (!record || !sight.row(record)) throw unknownRecord(['recordId']);
    return work(stage, record, sight);
  });
}

/** One transaction in the base of this table. `work` checks the rights with `openRequest`. */
export function writeAttached<T>(store: RecordStore, gate: Gate, tableId: Id<'table'>, work: (stage: Stage) => T): T {
  refuseReadOnly(gate);
  const baseId = store.memory.baseOf(tableId);
  if (!baseId) throw unknownTable();
  return store.transaction(baseId, gate.cause, work, (answer) => answer);
}
