import { AppError, asksForUser, isGroup, operandProblemForField } from '@sharetable/shared';
import type { FilterGroup, Id, OutputRecord } from '@sharetable/shared';
import { outputRecords } from './outputs.ts';
import { compileFilter } from '../filter/compile.ts';
import type { Gate } from '../gate.ts';
import type { BaseSchema } from '../memory/schema.ts';
import type { RecordStore } from '../records/store.ts';
import { Eyes } from '../query/eyes.ts';
import { orderedIds } from '../query/order.ts';
import { planOf, shapeOf } from '../query/plan.ts';
import type { Plan } from '../query/plan.ts';
import type { Breaks } from '../query/turns.ts';

interface Wanted { /** In the order of their number, or of the view. */ by: { filter: FilterGroup } | { viewId: Id<'view'> }; limit: number }

/** "Find records" of an automation. A condition without a value on its right side matches nothing: the value came from a step and was empty. */
export async function findRecords(store: RecordStore, gate: Gate, tableId: Id<'table'>, { by, limit }: Wanted, address: string, turns: Breaks): Promise<OutputRecord[]> {
  const { stage, release } = store.look(tableId);
  try {
    const plan = planOf(stage, gate, tableId, 'viewId' in by ? { viewId: by.viewId } : {});
    if ('filter' in by) { mustFit(stage.schema, by.filter); plan.filters.push(by.filter); }
    refuseCurrentUser(plan);
    const eyes = new Eyes(stage, gate);
    const ids = await orderedIds(eyes, plan, turns);
    const tests = plan.filters.map((filter) => compileFilter(filter, eyes.context));
    const output = outputRecords(stage, gate, address);
    const found: OutputRecord[] = [];
    for (const id of ids) {
      if (found.length === limit) break;
      // Somebody may have changed or deleted it during a break.
      const record = stage.record(tableId, id);
      if (record && tests.every((matches) => matches(record))) found.push(output(record));
      if (turns.due()) await turns.next();
    }
    return found;
  } finally { release(); }
}
export function refuseCurrentUser({ filters }: Pick<Plan, 'filters'>): void {
  if (filters.some(asksForUser)) throw new AppError('invalidRequest', 'This view asks who is looking at it, and an automation is nobody. Choose another view or conditions');
}
function mustFit(schema: BaseSchema, group: FilterGroup): void {
  for (const item of group.items) {
    if (isGroup(item)) { mustFit(schema, item); continue; }
    const field = schema.fields.get(item.fieldId);
    const problem = field && item.value !== undefined ? operandProblemForField(shapeOf(schema, field), item.operator, item.value) : null;
    if (problem) throw new AppError('invalidRequest', problem, { path: [item.fieldId] });
  }
}
