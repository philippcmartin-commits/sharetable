import { asField } from '@toastable/shared';
import type { FieldDescription, Id, PageButton } from '@toastable/shared';

/** A button of a page as a field of its table, so that grid, cards and record show it, and the keyboard reaches it, like any other button. The server knows no such field. */
export function buttonField(tableId: Id<'table'>, button: PageButton): FieldDescription {
  const { id, label, color = button.removes ? 'red' : 'green', automationId, address } = button;
  const field: FieldDescription = {
    id: asField(id), tableId, name: label, description: '', type: 'button', options: { label, color, automationId: automationId ?? null, ...(address ? { address } : {}) }, access: 'editable', revision: '',
  };
  known.set(field, button);
  return field;
}
/** No field of a table can do all of this, so its settings have no place for it. */
const known = new WeakMap<FieldDescription, PageButton>();
export const pageButtonOf = (field: FieldDescription): PageButton | undefined => known.get(field);
