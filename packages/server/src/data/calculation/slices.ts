import { COMPUTED_TYPES } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import type { Stage } from '../memory/stage.ts';
import type { RecordStore } from '../records/store.ts';
import { planOf } from './plan.ts';
import type { Plan } from './plan.ts';
import { recalculateFields, recalculateOnly } from './recalculate.ts';

/** How many records at once depends on how long the last ones took: some formulas cost a thousand times more than others. */
const [FIRST, MOST, SHORT_MS, LONG_MS] = [25, 1000, 10, 40];

/**
 * Works out these fields for all records of their tables, although no record changed, and everything that needs them. In slices with a pause
 * in between, each its own transaction, so that nobody has to wait for a large table (decision 004). `onSlice` ends the work if it throws.
 */
export async function recalculateInSlices(store: RecordStore, baseId: Id<'base'>, byTable: ReadonlyMap<Id<'table'>, readonly Id<'field'>[]>, onSlice?: () => void): Promise<void> {
  for (const [tableId, fieldIds] of byTable) await inSlices(store, baseId, tableId, (stage, ids) => { recalculateFields(stage, fieldIds, ids); }, onSlice);
}

/**
 * Works out all results of a base in which none is there yet, each cell once. For a store that doesn't recalculate by itself. `begin` hears how
 * many records there are to go through, `onSlice` how many of them a slice did; it ends the work if it throws.
 */
export async function calculateAll(store: RecordStore, baseId: Id<'base'>, begin: (records: number) => void, onSlice: (records: number) => void): Promise<void> {
  const schema = store.memory.schema(baseId);
  if (!schema) return;
  const rounds = roundsOf(planOf(schema), (id) => { const field = schema.fields.get(id); return field && COMPUTED_TYPES.has(field.type) ? field.tableId : null; });
  for (const { tableId } of rounds) await store.memory.ready(tableId);
  const hold = store.memory.hold(baseId);
  begin(rounds.reduce((sum, { tableId }) => sum + (hold?.table(tableId)?.size ?? 0), 0));
  hold?.release();
  // One after the other. If each slice passed its results on, a rollup of many records would be worked out again with every slice of them.
  for (const { tableId, fieldIds } of rounds) {
    await inSlices(store, baseId, tableId, (stage, ids) => { recalculateOnly(stage, fieldIds, ids); }, onSlice);
  }
}

interface Round { tableId: Id<'table'>; fieldIds: Id<'field'>[] }
/** Fields of one table that can be worked out in one go. What they need from other records is done in an earlier round. `tableOf`: null for fields without a result. */
export function roundsOf({ order, graph }: Pick<Plan, 'order' | 'graph'>, tableOf: (id: Id<'field'>) => Id<'table'> | null): Round[] {
  const levels = new Map<Id<'field'>, number>();
  const rounds: Map<Id<'table'>, Round>[] = [];
  for (const id of order) {
    const needs = graph.circular.has(id) ? [] : graph.needs.get(id) ?? [];
    const level = needs.reduce((most, { fieldId, through }) => Math.max(most, (levels.get(fieldId) ?? 0) + (through === null ? 0 : 1)), 0);
    levels.set(id, level);
    const tableId = tableOf(id);
    if (tableId === null) continue;
    const round = (rounds[level] ??= new Map()).get(tableId);
    if (round) round.fieldIds.push(id);
    else rounds[level].set(tableId, { tableId, fieldIds: [id] });
  }
  return rounds.flatMap((round) => [...round.values()]);
}

async function inSlices(store: RecordStore, baseId: Id<'base'>, tableId: Id<'table'>, work: (stage: Stage, ids: Id<'record'>[]) => void, onSlice?: (records: number) => void): Promise<void> {
  await store.memory.ready(tableId);
  const hold = store.memory.hold(baseId);
  const ids = [...hold?.table(tableId)?.keys() ?? []];
  hold?.release();
  let size = FIRST;
  for (let start = 0, next = 0; start < ids.length; start = next) {
    // The base can be deleted during the pause. Fields and records that are gone are skipped.
    if (!store.memory.schema(baseId)) return;
    const began = performance.now();
    next = start + size;
    store.transaction(baseId, { userId: null, via: 'clock' }, (stage) => { work(stage, ids.slice(start, next)); }, () => undefined);
    onSlice?.(Math.min(next, ids.length) - start);
    const took = performance.now() - began;
    if (took < SHORT_MS) size = Math.min(MOST, size * 2);
    else if (took > LONG_MS) size = Math.max(1, Math.floor(size / 2));
    await new Promise((resolve) => { setImmediate(resolve); });
  }
}
