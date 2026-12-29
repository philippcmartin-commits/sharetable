import type { Id, PageSource } from '@toastable/shared';

type Listed = PageSource['fields'][number];
type FieldId = Id<'field'>;
/** What is hidden can't be changed either. Whether it stays in the list because something uses it is decided by `../draft/used.ts`. */
export function withShown(fields: readonly Listed[], ids: readonly FieldId[], shown: boolean): Listed[] {
  const known = fields.map((field) => {
    if (!ids.includes(field.fieldId) || field.shown === shown) return field;
    const { showIf: _showIf, ...rest } = field;
    return shown ? { ...field, shown } : { ...rest, shown, editable: false, linkChoices: null };
  });
  const added = shown ? ids.filter((id) => !fields.some(({ fieldId }) => fieldId === id)).map((fieldId) => ({ fieldId, editable: false, shown, linkChoices: null })) : [];
  // What is shown from now on comes last, where it can be seen that it has come.
  const isNew = (field: Listed): boolean => shown && ids.includes(field.fieldId) && !fields.includes(field);
  return [...known.filter((field) => !isNew(field)), ...known.filter(isNew), ...added];
}
/** `before`: null for the end. */
export function movedBefore(fields: readonly Listed[], id: FieldId, before: FieldId | null): Listed[] {
  const one = fields.find(({ fieldId }) => fieldId === id);
  if (!one || id === before) return [...fields];
  const rest = fields.filter((field) => field !== one);
  const at = before === null ? rest.length : rest.findIndex(({ fieldId }) => fieldId === before);
  return at < 0 ? [...fields] : rest.toSpliced(at, 0, one);
}
