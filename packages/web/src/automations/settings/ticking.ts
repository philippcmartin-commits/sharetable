import type { BaseDescription, FieldDescription, Id } from '@sharetable/shared';
import { dependentsOf } from '../../structure/field/dependents.ts';

/** What stands between quotation marks or braces is a text or the name of a field, not a function. */
const NAMES = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\{(?:\\.|[^}\\])*\}/gs;
const CLOCK = /\b(?:NOW|FROMNOW|TONOW)\s*\(/i;
const asksForTheTime = (field: FieldDescription): boolean => (field.type === 'formula' || field.type === 'rollup') && CLOCK.test(field.options.formula.replace(NAMES, ' '));

/**
 * The fields of a table that change without an edit, because they or something they use ask for the current time. The server works them out
 * every five minutes. TODAY() isn't meant: once a day is what people expect.
 */
export function tickingFields(base: Pick<BaseDescription, 'tables'>, tableId: Id<'table'>): FieldDescription[] {
  const all = base.tables.flatMap(({ fields }) => fields);
  const found = new Set(all.filter(asksForTheTime));
  // The set grows while it is walked through, until nothing new uses any of them.
  for (const field of found) for (const { id } of dependentsOf(base, field).fields) { const user = all.find((one) => one.id === id); if (user) found.add(user); }
  return all.filter((field) => field.tableId === tableId && found.has(field));
}
