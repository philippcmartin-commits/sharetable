import type { FieldDescription, Id, PageConfig } from '@toastable/shared';

type PageButton = Extract<PageConfig, { type: 'list' }>['buttons'][number];
/** No field of the server begins like this. */
const MARK = 'fld~';

/** A button of a page as a field of its table, so that grid, cards and record show it, and the keyboard reaches it, like any other button. The server knows no such field. */
export function buttonField(tableId: Id<'table'>, { id, label, automationId, address, pageId }: PageButton): FieldDescription {
  const field: FieldDescription = {
    id: `${MARK}${id}`, tableId, name: label, description: '', type: 'button', options: { label, color: 'green', automationId: automationId ?? null, ...(address ? { address } : {}) }, access: 'editable', revision: '',
  };
  if (pageId) opened.set(field, pageId);
  return field;
}
/** No field of a table can do this, so its settings have no place for it. */
const opened = new WeakMap<FieldDescription, Id<'page'>>();
export const pageOpenedBy = (field: FieldDescription): Id<'page'> | undefined => opened.get(field);
export const pageButtonIn = (fieldId: string): string | null => (fieldId.startsWith(MARK) ? fieldId.slice(MARK.length) : null);
