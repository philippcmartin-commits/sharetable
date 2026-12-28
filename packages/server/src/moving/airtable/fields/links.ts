import { phrase } from '@sharetable/shared';
import type { Said } from '@sharetable/shared';
import { idFor } from '../ids.ts';
import { isTrueAt, textAt } from '../loose.ts';
import type { FieldThere, TableThere } from '../schema.ts';

interface LinkPlan { options: { tableId: string; reverseFieldId?: string; side?: 'from' | 'to' }; prefersOne: boolean; notes: Said[] }

/** null: it leads to a table that can't be read. Both fields of a pair name each other; the first one of the base owns the links. */
export function linkOf(field: FieldThere, table: TableThere, tables: readonly TableThere[]): LinkPlan | null {
  const target = tables.find((one) => one.id === textAt(field.options, 'linkedTableId'));
  if (!target) return null;
  const notes: Said[] = [];
  if (textAt(field.options, 'viewIdForRecordSelection') !== undefined) notes.push(phrase('Records could only be chosen from one view there. Here all of the table can be chosen'));
  const plan = { options: { tableId: idFor('table', target.id) }, prefersOne: isTrueAt(field.options, 'prefersSingleRecordLink'), notes };
  const inverse = textAt(field.options, 'inverseLinkFieldId');
  if (inverse === undefined || inverse === field.id) return plan;
  const other = target.fields.find((one) => one.id === inverse);
  const isPair = other?.type === 'multipleRecordLinks' && textAt(other.options, 'inverseLinkFieldId') === field.id && textAt(other.options, 'linkedTableId') === table.id;
  if (!isPair) { notes.push(phrase('The field on the other side of this link can’t be read, so the link has one side here')); return plan; }
  const isFirst = placeOf(field.id, tables) < placeOf(inverse, tables);
  return { ...plan, options: { ...plan.options, reverseFieldId: idFor('field', inverse), side: isFirst ? 'from' : 'to' } };
}
const placeOf = (id: string, tables: readonly TableThere[]): number => tables.flatMap((table) => table.fields).findIndex((field) => field.id === id);
