import type { Field, Id } from '@toastable/shared';
import { lookOf } from '../cells/context.ts';

/**
 * A field as somebody has to know it who gets its values, but not where they come from: name, type and how it looks. A lookup is described as the field at
 * the end of it. What a formula reads and which records a link offers stay unsaid. undefined: the field at the end was deleted.
 */
export function shownAs(field: Field, find: (id: Id<'field'>) => Field | undefined): Field | undefined {
  const look = lookOf(field, { field: find });
  if (!look) return undefined;
  const { id, tableId, name } = field;
  const as = (type: Field['type'], options: object): Field => ({ id, tableId, name, description: '', type, options }) as Field;
  switch (look.type) {
    case 'formula': case 'rollup': return as('formula', { formula: '', result: look.options.result, timeZone: look.options.timeZone });
    case 'button': return as('button', { label: look.options.label, color: look.options.color, automationId: null });
    case 'count': return as('number', { precision: 0, allowNegative: false });
    case 'link': return as('link', { ...look.options, reverseFieldId: null, side: 'from' });
    case 'modifiedTime': case 'modifiedBy': return as(look.type, { ...look.options, watchedFieldIds: null });
    default: return as(look.type, look.options);
  }
}
