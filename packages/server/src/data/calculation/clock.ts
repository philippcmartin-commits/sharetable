import type { Field, Id } from '@sharetable/shared';
import { dayOf } from '../../time/zones.ts';
import type { RecordStore } from '../records/store.ts';
import { planOf } from './plan.ts';
import type { ClockNeed, Plan } from './plan.ts';
import { recalculateInSlices } from './slices.ts';

/**
 * Works out what changed only because time passed since `sinceMs`: fields with NOW() always, those with TODAY() or "is today" when their
 * day changed.
 */
export const recalculateByClock = (store: RecordStore, baseId: Id<'base'>, sinceMs: number, nowMs: number): Promise<void> =>
  recalculateSome(store, baseId, ({ id }, { clock }) => { const need = clock.get(id); return need !== undefined && isDue(need, sinceMs, nowMs); });
const isDue = ({ now, zones }: ClockNeed, sinceMs: number, nowMs: number): boolean => now || [...zones].some((zone) => dayOf(sinceMs, zone) !== dayOf(nowMs, zone));

const PEOPLE: ReadonlySet<Field['type']> = new Set(['singleUser', 'multiUser', 'createdBy', 'modifiedBy']);
/** Works out what shows the names of people, after someone got another one. Their cells only have IDs, but formulas keep the text. */
export const recalculatePeople = (store: RecordStore, baseId: Id<'base'>): Promise<void> =>
  recalculateSome(store, baseId, ({ id, type }, { graph }) => PEOPLE.has(type) && graph.neededBy.has(id));

async function recalculateSome(store: RecordStore, baseId: Id<'base'>, isMeant: (field: Field, plan: Plan) => boolean): Promise<void> {
  const schema = store.memory.schema(baseId);
  if (!schema) return;
  const plan = planOf(schema);
  const byTable = new Map<Id<'table'>, Id<'field'>[]>();
  for (const field of schema.fields.values()) if (isMeant(field, plan)) byTable.set(field.tableId, [...(byTable.get(field.tableId) ?? []), field.id]);
  await recalculateInSlices(store, baseId, byTable);
}
