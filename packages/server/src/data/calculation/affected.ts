import { isWorkedOut, workedAs } from '@toastable/shared';
import type { Field, Id } from '@toastable/shared';
import type { BaseSchema } from '../memory/schema.ts';
import { planOf } from './plan.ts';

/** Computed fields to work out again for all records after tables or fields changed. Whatever needs them follows by itself. */
export function affectedFields(before: BaseSchema | null, after: BaseSchema): Set<Id<'field'>> {
  const all = [...after.fields.values()].filter((field) => isWorkedOut(field)).map((field) => field.id);
  if (before?.timeZone !== after.timeZone) return new Set(all);
  const found = new Set<Id<'field'>>();
  const changed = new Set<Id<'field'>>();
  for (const id of new Set([...before.fields.keys(), ...after.fields.keys()])) if (meaningOf(before.fields.get(id)) !== meaningOf(after.fields.get(id))) changed.add(id);
  // Links show the primary field of the other table. Another one there means other names here.
  for (const field of after.fields.values()) {
    if (field.type === 'link' && before.tables.get(field.options.tableId)?.primaryFieldId !== after.tables.get(field.options.tableId)?.primaryFieldId) changed.add(field.id);
  }
  for (const id of changed) {
    found.add(id);
    // Also as it was before: a formula whose field is gone doesn't name it as needed any more.
    for (const schema of [before, after]) for (const user of askingForEdits(schema, id)) found.add(user);
    for (const schema of [before, after]) for (const user of planOf(schema).graph.neededBy.get(id) ?? []) for (const one of [user.fieldId, ...throughLinks(schema, user.fieldId)]) found.add(one);
  }
  return new Set(all.filter((id) => found.has(id)));
}
/** A link that shows a changed name is worked out by nobody, so go on to who reads it. */
const throughLinks = (schema: BaseSchema, id: Id<'field'>): Id<'field'>[] =>
  (schema.fields.get(id)?.type === 'link' ? (planOf(schema).graph.neededBy.get(id) ?? []).map((user) => user.fieldId) : []);

/** Formulas that only want to know when the field was edited. They don't need its value, so the graph doesn't have them. */
const askingForEdits = (schema: BaseSchema, id: Id<'field'>): Id<'field'>[] => [...planOf(schema).formulas].flatMap(([user, formula]) =>
  (typeof formula !== 'string' && formula.modifiedOf instanceof Set && formula.modifiedOf.has(id) ? [user] : []));

/** Name and description don't matter: formulas know fields by their ID. Neither does what stands on a button. */
function meaningOf(field: Field | undefined): string {
  if (!field) return '';
  return field.type === 'button' && !field.options.address ? field.type : JSON.stringify([field.type, workedAs(field).options]);
}
