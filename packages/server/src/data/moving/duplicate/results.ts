import { COMPUTED_TYPES } from '@sharetable/shared';
import type { Field, Id } from '@sharetable/shared';
import { planOf } from '../../calculation/plan.ts';
import type { BaseSchema } from '../../memory/schema.ts';

/**
 * Results that say the same of the copy once IDs of the table's own records and options are the new ones. What comes back to the original through another table
 * keeps the old ones: such a field shows records of the original, also in the copy.
 */
export function ownResults(schema: BaseSchema, tableId: Id<'table'>): ReadonlySet<Id<'field'>> {
  const { needs } = planOf(schema).graph;
  const comesBack = (start: Id<'field'>): boolean => {
    const seen = new Set<string>();
    const open = [{ id: start, isAway: false }];
    for (let next = open.pop(); next; next = open.pop()) {
      const field = schema.fields.get(next.id);
      const key = `${next.id} ${next.isAway}`;
      if (!field || seen.has(key)) continue;
      seen.add(key);
      const isAway = next.isAway || field.tableId !== tableId;
      if (isAway && (field.tableId === tableId || (field.type === 'link' && field.options.tableId === tableId))) return true;
      for (const { fieldId } of needs.get(next.id) ?? []) open.push({ id: fieldId, isAway });
    }
    return false;
  };
  return new Set((schema.tables.get(tableId)?.fields ?? []).filter((field: Field) => COMPUTED_TYPES.has(field.type) && !comesBack(field.id)).map(({ id }) => id));
}
