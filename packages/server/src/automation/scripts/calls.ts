import { AppError, SCRIPT_ASKS, SCRIPT_MOST } from '@sharetable/shared';
import type { ScriptCallName, ScriptCalls, ScriptLimits, ToRunner } from '@sharetable/shared';
import { scriptRecords } from '../../data/automations/scriptRecords.ts';
import type { Gate } from '../../data/gate.ts';
import type { Breaks } from '../../data/query/turns.ts';
import { createRecords, deleteRecords, updateRecords } from '../../data/records/write.ts';
import type { RecordStore } from '../../data/records/store.ts';
import { explain } from '../running/failures.ts';
import type { Fetch } from './fetch/fetch.ts';
import { FetchFailure } from './fetch/failure.ts';
import { cellsFrom } from './values.ts';

/** What the calls of one script work with. */
export interface Calling {
  store: RecordStore; /** Of the automation: everything in its base, nothing outside. */ gate: Gate; /** Where the server is reached. */ address: string;
  turns: Breaks; limits: ScriptLimits; fetch: Fetch;
  /** Ends when the script does. */ signal: AbortSignal; /** Resolves when the runner has room for more. */ send(line: string): Promise<void>;
  onError(error: unknown): void;
}
type Handlers = { [N in ScriptCallName]: (ask: ScriptCalls[N]['ask'], calling: Calling, call: number) => Promise<ScriptCalls[N]['answer']> };

/** In one part. Few enough that writing them down takes a moment only. */
const PART = { records: 200, characters: 250_000 };

const HANDLERS: Handlers = {
  async selectRecords(ask, { store, gate, address, turns, signal, send }, call) {
    let part: string[] = [];
    let size = 0;
    const flush = async (): Promise<void> => {
      const line = `{"type":"part","call":${call},"records":[${part.join(',')}]}`;
      part = [];
      size = 0;
      await send(line);
    };
    for await (const record of scriptRecords(store, gate, ask, address, turns)) {
      signal.throwIfAborted();
      const text = JSON.stringify(record);
      part.push(text);
      size += text.length;
      if (part.length >= PART.records || size >= PART.characters) await flush();
    }
    if (part.length > 0) await flush();
    return null;
  },
  async createRecords({ tableId, records }, calling) {
    const { store, gate } = calling;
    await readyFor(calling, tableId, records.length);
    const schema = store.memory.schema(baseOf(gate));
    return createRecords(store, gate, { tableId, records: records.map((fields) => ({ fields: cellsFrom(schema, fields) })) }).records.map(({ id }) => id);
  },
  async updateRecords({ tableId, records }, calling) {
    const { store, gate } = calling;
    await readyFor(calling, tableId, records.length);
    const schema = store.memory.schema(baseOf(gate));
    updateRecords(store, gate, { tableId, records: records.map(({ id, fields }) => ({ id, fields: cellsFrom(schema, fields) })) });
    return null;
  },
  async deleteRecords({ tableId, recordIds }, calling) {
    await readyFor(calling, tableId, recordIds.length);
    deleteRecords(calling.store, calling.gate, { tableId, ids: recordIds });
    return null;
  },
  fetch: (ask, { fetch, signal }) => fetch(ask, signal),
};
const baseOf = ({ actor }: Gate): `app${string}` => { if (actor.kind !== 'automation') throw new Error('A script runs for an automation'); return actor.baseId; };

/** Before a write: not too much, a table that is in memory, and a turn. */
async function readyFor({ store, turns, limits, signal }: Calling, tableId: `tbl${string}`, records: number): Promise<void> {
  if (records > limits.recordsPerBatch) throw new AppError('tooLarge', `At most ${limits.recordsPerBatch} records at once, but there are ${records}. Split the list and write one part after the other`);
  await store.memory.ready(tableId);
  if (turns.due()) await turns.next();
  signal.throwIfAborted();
}

/** Entries of all lists and objects inside. 50 records with all fields that a table can have are far below. */
const MOST_ENTRIES = 60_000;
/** The schema notes each wrong entry, so for millions of them it would need gigabytes. The program of a script never sends that, but one that somebody took over could. */
function isCrowded(ask: unknown): boolean {
  const open = [ask];
  let entries = 0;
  for (let one = open.pop(); one !== undefined; one = open.pop()) {
    if (typeof one !== 'object' || one === null) continue;
    const inside: unknown[] = Array.isArray(one) ? one : Object.values(one);
    entries += inside.length;
    if (entries > MOST_ENTRIES) return true;
    for (const each of inside) if (typeof each === 'object' && each !== null) open.push(each);
  }
  return false;
}

/** Carries out one call. Whatever goes wrong becomes an answer that the script can catch. Throws only when the script is over. */
export async function carryOutCall(name: ScriptCallName, ask: unknown, calling: Calling, call: number): Promise<ToRunner> {
  try {
    if (isCrowded(ask)) throw new AppError('tooLarge', 'This is too much at once. Split it and send one part after the other');
    const { data, error } = SCRIPT_ASKS[name].safeParse(ask);
    if (error) throw misshapen(name, ask, error.issues[0]?.path ?? []);
    // Name and question belong together, which the types can't follow through the table.
    return { type: 'answer', call, ok: true, answer: await (HANDLERS[name] as (ask: unknown, calling: Calling, call: number) => Promise<unknown>)(data, calling, call) };
  } catch (error) {
    // Cut off because the script is over. Nobody waits for the answer, and it is no fault.
    if (calling.signal.aborted) throw error;
    return { type: 'answer', call, ok: false, error: refusal(error, calling) };
  }
}
function misshapen(name: ScriptCallName, ask: unknown, path: PropertyKey[]): AppError {
  const ids = typeof ask === 'object' && ask !== null && 'recordIds' in ask ? ask.recordIds : null;
  if (name === 'selectRecords' && Array.isArray(ids) && ids.length > SCRIPT_MOST.recordIds) return new AppError('tooLarge', `At most ${SCRIPT_MOST.recordIds} record IDs at once, but there are ${ids.length}`);
  return new AppError('invalidRequest', `This is not what “${name}” needs${path.length > 0 ? `, look at ${path.map(String).join(' › ')}` : ''}`);
}
/** Code and message, never the inside of the server. */
function refusal(error: unknown, { store, gate, onError }: Calling): { code: string; message: string } {
  if (error instanceof FetchFailure) return { code: 'fetchFailed', message: error.message };
  const { message, internal } = explain(error, (id) => store.memory.schema(baseOf(gate))?.fields.get(id));
  if (internal) onError(error);
  const { code = 'serverError', path = undefined } = error instanceof AppError ? error : {};
  const [list, index] = path ?? [];
  return { code, message: (list === 'records' || list === 'ids') && typeof index === 'number' ? `Record ${index + 1} of the list: ${message}` : message };
}
