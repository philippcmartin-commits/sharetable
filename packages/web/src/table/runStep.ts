import type { ApiRecord, Id, ReadAt } from '@toastable/shared';
import { ApiError } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { mostAtOnce } from '../api/linkDoor.ts';
import { patiently } from '../api/patiently.ts';
import { batchesOf, isSameValue } from './steps.ts';
import type { Step, Write } from './steps.ts';

type RecordId = Id<'record'>;
/**
 * `back`: takes back what was done here. `rest`: not tried, because `error` stopped it. `left`: single records where it can't be done any more,
 * for example because somebody else has changed the cell since. Those never stop the others.
 */
export interface Outcome { back: Step[]; rest: Step[]; left: { id: string; error: unknown }[]; error: unknown }

/** Carries out one step of undo or redo, as many records with each request as it can take. */
export async function runStep(place: { baseId: Id<'base'>; tableId: Id<'table'> }, step: Step, onAnswer: (answer: ReadAt & { records: ApiRecord[] }) => void): Promise<Outcome> {
  const left: Outcome['left'] = [];
  const most = mostAtOnce(place.baseId);
  if (step.kind === 'edit') {
    const done: Write[] = [];
    const add = (write: Write, record: ApiRecord | undefined): void => {
      if (record) done.push({ id: write.id, fields: write.found, found: Object.fromEntries(Object.keys(write.fields).map((id) => [id, record.fields[id] ?? null])), ifRevision: record.revision });
    };
    const { rest, error } = await inBatches(step.writes, most, async (batch) => {
      const answer = await call('updateRecords', { params: place, body: { records: batch.map(({ id, fields, ifRevision }) => ({ id: id as RecordId, fields, ifRevision })) } });
      onAnswer(answer);
      const records = new Map(answer.records.map((record) => [record.id, record]));
      for (const write of batch) add(write, records.get(write.id));
    }, async (write, problem) => {
      if (problem.code === 'conflict') {
        const now = await patiently(() => call('readRecord', { params: { ...place, recordId: write.id } }));
        onAnswer({ records: [now], readAt: now.readAt });
        // It is as it should be: the answer to an earlier try got lost, or somebody else took it back.
        if (Object.entries(write.fields).every(([id, value]) => isSameValue(value, now.fields[id]))) { add(write, now); return; }
      }
      left.push({ id: write.id, error: problem });
    }, ({ id }) => id);
    return { back: done.length > 0 ? [{ kind: 'edit', writes: done }] : [], rest: rest.length > 0 ? [{ kind: 'edit', writes: rest }] : [], left, error };
  }
  const done: string[] = [];
  const elsewhere = step.tableId === undefined ? {} : { tableId: step.tableId };
  const { rest, error } = await inBatches(step.ids, most, async (ids) => {
    if (step.kind === 'remove') await call('deleteRecords', { params: { ...place, ...elsewhere }, body: { ids: ids as RecordId[] } });
    else await call('restore', { params: { baseId: place.baseId }, body: { ids: ids as RecordId[] } });
    done.push(...ids);
    // What should go and is gone already needs no word.
  }, (id, problem) => { if (step.kind === 'restore') left.push({ id, error: problem }); });
  return { back: done.length > 0 ? [{ kind: step.kind === 'remove' ? 'restore' : 'remove', ids: done, ...elsewhere }] : [], rest: rest.length > 0 ? [{ ...step, ids: rest }] : [], left, error };
}

/** One batch after the other. If the server names one record as the problem, the others of its batch are sent without it. Any other error ends it. */
async function inBatches<T>(all: readonly T[], most: number, send: (batch: readonly T[]) => Promise<void>, onLeft: (one: T, error: ApiError) => void | Promise<void>, idOf?: (one: T) => string): Promise<{ rest: T[]; error: unknown }> {
  const waiting = batchesOf(all, most, idOf);
  while (waiting[0]) {
    let [batch] = waiting;
    try {
      while (batch.length > 0) {
        try { await patiently(() => send(batch)); break; } catch (error) {
          const at = error instanceof ApiError && (error.path[0] === 'records' || error.path[0] === 'ids') ? error.path[1] : undefined;
          const one = typeof at === 'number' ? batch[at] : undefined;
          if (one === undefined) throw error;
          await onLeft(one, error as ApiError);
          batch = batch.toSpliced(at as number, 1);
        }
      }
    } catch (error) { return { rest: [batch, ...waiting.slice(1)].flat(), error }; }
    waiting.shift();
  }
  return { rest: [], error: null };
}
