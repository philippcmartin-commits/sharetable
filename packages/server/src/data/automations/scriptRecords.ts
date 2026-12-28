import type { Field, Id, ReadCell, ScriptCalls, ScriptRecord, StoredRecord } from '@sharetable/shared';
import { compareKeys, sortKey } from '../cells/compare.ts';
import { cellText } from '../cells/text.ts';
import { readCell } from '../cells/read.ts';
import { compileFilter } from '../filter/compile.ts';
import type { Gate } from '../gate.ts';
import { nameOf } from '../memory/names.ts';
import { fileUrl } from '../query/answer.ts';
import { Eyes } from '../query/eyes.ts';
import { orderedIds } from '../query/order.ts';
import { planOf } from '../query/plan.ts';
import type { Plan } from '../query/plan.ts';
import type { Breaks } from '../query/turns.ts';
import type { RecordStore } from '../records/store.ts';
import { refuseCurrentUser } from './find.ts';

/**
 * The records a script asks for, one after the other, with breaks. Which ones and in which order is decided at the beginning, so none comes
 * twice, whatever happens meanwhile. One that was deleted or left the view by the time it is its turn is left out.
 */
export async function* scriptRecords(store: RecordStore, gate: Gate, ask: ScriptCalls['selectRecords']['ask'], address: string, turns: Breaks): AsyncGenerator<ScriptRecord> {
  const { tableId, viewId, fieldIds, recordIds, sorts = [] } = ask;
  await store.memory.ready(tableId);
  const { stage, release } = store.look(tableId);
  try {
    const plan = planOf(stage, gate, tableId, {
      fields: fieldIds, ...(viewId ? { viewId } : {}), ...(sorts.length > 0 ? { sort: sorts.map(({ fieldId, direction }) => ({ field: fieldId, direction })) } : {}),
    });
    refuseCurrentUser(plan);
    const eyes = new Eyes(stage, gate);
    const tests = plan.filters.map((filter) => compileFilter(filter, eyes.context));
    const current = (id: Id<'record'>): StoredRecord | undefined => { const record = stage.record(tableId, id); return record && tests.every((test) => test(record)) ? record : undefined; };
    const ids = recordIds ? chosen(eyes, sorts.length > 0 ? plan.sort : [], [...new Set(recordIds)].flatMap((id) => current(id) ?? [])) : await orderedIds(eyes, plan, turns);
    const written = writer(eyes, plan.columns, address);
    for (const id of ids) {
      const record = current(id);
      if (record) yield written(record);
      if (turns.due()) await turns.next();
    }
  } finally { release(); }
}
/** A few records by their IDs, without reading the whole table. In the order they were asked for, unless there is a sort. */
function chosen(eyes: Eyes, sort: Plan['sort'], records: StoredRecord[]): Id<'record'>[] {
  const levels = sort.map(({ field, direction }) => ({ keyOf: sortKey(field, eyes.context), field, turned: direction === 'desc' ? -1 : 1 }));
  const keyed = records.map((record) => ({ record, keys: levels.map(({ keyOf, field }) => keyOf(eyes.see(record, field))) }));
  if (levels.length > 0) {
    keyed.sort((a, b) => {
      for (const [level, { turned }] of levels.entries()) { const order = compareKeys(a.keys[level] ?? null, b.keys[level] ?? null); if (order !== 0) return order * turned; }
      return a.record.number - b.record.number;
    });
  }
  return keyed.map(({ record }) => record.id);
}
function writer(eyes: Eyes, columns: readonly Field[], address: string): (record: StoredRecord) => ScriptRecord {
  return (record) => {
    const cells: Record<Id<'field'>, ReadCell> = {};
    const strings: Record<Id<'field'>, string> = {};
    for (const field of columns) {
      const seen = eyes.see(record, field);
      const cell = readCell(field, seen, eyes.context, (id) => address + fileUrl(eyes.stage.schema.id, record, field, id));
      if (cell === null) continue;
      cells[field.id] = cell;
      const text = cellText(field, seen, eyes.context);
      if (text !== '' && text !== cell) strings[field.id] = text;
    }
    return { id: record.id, name: nameOf({ schema: eyes.stage.schema, context: eyes.context }, record), cells, strings };
  };
}
