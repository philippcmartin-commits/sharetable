import { fieldsInFilter, workedAs } from '@toastable/shared';
import type { Field, Id } from '@toastable/shared';

/** `through`: the needed field sits in the table this link field points to. null: in the same record. */
export interface Need { fieldId: Id<'field'>; through: Id<'field'> | null }
export interface FieldGraph {
  /** Needed fields first. Recalculating in this order touches every cell at most once. */ order: readonly Id<'field'>[];
  needs: ReadonlyMap<Id<'field'>, readonly Need[]>;
  /** The other direction: who has to be recalculated when this field changes. */ neededBy: ReadonlyMap<Id<'field'>, readonly Need[]>;
  /** Fields that need themselves, directly or through others. Empty for a base that was saved properly. */ circular: ReadonlySet<Id<'field'>>;
}

/**
 * What a field needs. `formulaFields` are the fields a formula reads, from compiling it.
 * A link field needs the primary field of the other table, because its cell shows that name. So everything that uses
 * the link, in this record or further away, is recalculated when a linked record is renamed.
 */
export function needsOf(one: Field, formulaFields: ReadonlySet<Id<'field'>>, primaryOf: (tableId: Id<'table'>) => Id<'field'> | null): Need[] {
  const field = workedAs(one);
  const inFilter = (filter: Parameters<typeof fieldsInFilter>[0] | null, through: Id<'field'>): Need[] => (filter ? [...fieldsInFilter(filter)].map((fieldId) => ({ fieldId, through })) : []);
  switch (field.type) {
    case 'formula': return [...formulaFields].map((fieldId) => ({ fieldId, through: null }));
    case 'link': { const primary = primaryOf(field.options.tableId); return primary ? [{ fieldId: primary, through: field.id }] : []; }
    case 'count': return [{ fieldId: field.options.linkFieldId, through: null }, ...inFilter(field.options.filter, field.options.linkFieldId)];
    case 'lookup': case 'rollup': {
      const { linkFieldId, targetFieldId, filter } = field.options;
      return [{ fieldId: linkFieldId, through: null }, { fieldId: targetFieldId, through: linkFieldId }, ...inFilter(filter, linkFieldId)];
    }
    default: return [];
  }
}

export function buildGraph(needs: ReadonlyMap<Id<'field'>, readonly Need[]>): FieldGraph {
  const neededBy = new Map<Id<'field'>, Need[]>();
  const open = new Map<Id<'field'>, number>();
  for (const [fieldId, list] of needs) {
    // Needs of fields that no longer exist can't be waited for; the field shows an error on its own.
    const real = list.filter((need) => needs.has(need.fieldId));
    open.set(fieldId, new Set(real.map((need) => need.fieldId)).size);
    for (const { fieldId: needed, through } of real) {
      const users = neededBy.get(needed) ?? [];
      users.push({ fieldId, through });
      neededBy.set(needed, users);
    }
  }
  const order: Id<'field'>[] = [...open].filter(([, count]) => count === 0).map(([id]) => id);
  for (let index = 0; index < order.length; index += 1) {
    const done = order[index];
    if (!done) break;
    for (const user of new Set((neededBy.get(done) ?? []).map((need) => need.fieldId))) {
      const left = (open.get(user) ?? 0) - 1;
      open.set(user, left);
      if (left === 0) order.push(user);
    }
  }
  const placed = new Set(order);
  return { order, needs, neededBy, circular: onCircle(needs, placed) };
}

/** Of the fields without a place in the order, only those that really need themselves; the others merely depend on such a circle. */
function onCircle(needs: ReadonlyMap<Id<'field'>, readonly Need[]>, placed: ReadonlySet<Id<'field'>>): Set<Id<'field'>> {
  const left = [...needs.keys()].filter((id) => !placed.has(id));
  return new Set(left.filter((start) => {
    const seen = new Set<Id<'field'>>();
    const next = [start];
    for (let current = next.pop(); current; current = next.pop()) {
      for (const { fieldId } of needs.get(current) ?? []) {
        if (fieldId === start) return true;
        if (!placed.has(fieldId) && !seen.has(fieldId)) { seen.add(fieldId); next.push(fieldId); }
      }
    }
    return false;
  }));
}
