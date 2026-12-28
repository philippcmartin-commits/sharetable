import type { FieldDescription, Id, PageConfig } from '@sharetable/shared';

type PageButton = Extract<PageConfig, { type: 'list' }>['buttons'][number];
/** No field of the server begins like this. */
const MARK = 'fld~';

/** A button of a page as a field of its table, so that grid, cards and record show it, and the keyboard reaches it, like any other button. The server knows no such field. */
export const buttonField = (tableId: Id<'table'>, { id, label, automationId }: PageButton): FieldDescription => ({
  id: `${MARK}${id}`, tableId, name: label, description: '', type: 'button', options: { label, color: 'green', automationId }, access: 'editable', revision: '',
});
export const pageButtonIn = (fieldId: string): string | null => (fieldId.startsWith(MARK) ? fieldId.slice(MARK.length) : null);
