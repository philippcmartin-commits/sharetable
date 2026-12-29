import { NAMING_TYPES, READ_ONLY_TYPES, t } from '@toastable/shared';
import type { BaseDescription, FieldDescription, FilterGroup, FormConfig, FormField, FormQuestion, Id, TableDescription } from '@toastable/shared';
import { conditionsIn } from '../../table/viewConfig.ts';

type FieldId = Id<'field'>;
type Fields = FormConfig['fields'];

export const newQuestion = (fieldId: FieldId): FormField => ({ fieldId, required: false, help: '', showIf: null, asked: true, linkChoices: null });
/** Why nobody can be asked for this field. null: they can. */
export function whyNotAsked(field: FieldDescription): string | null {
  switch (field.type) {
    case 'button': return t('A button has nothing to answer.');
    case 'lookup': case 'rollup': case 'count': case 'formula': return t('It is calculated from other fields.');
    default: return READ_ONLY_TYPES.has(field.type) ? t('The app fills it in by itself.') : field.access === 'editable' ? null : t('You can\'t change this field.');
  }
}
/** The question as it will look, without what only the server knows. */
export function asQuestion(field: FieldDescription, { label, help, required, defaultValue }: Pick<FormField, 'label' | 'help' | 'required' | 'defaultValue'>): FormQuestion {
  return { fieldId: field.id, required, help, showIf: null, ...(label ? { label } : {}), ...(defaultValue === undefined ? {} : { defaultValue }), hasChoices: true,
    field: { id: field.id, name: field.name, type: field.type, options: field.type === 'link' ? { single: field.options.single } : field.options } as FormQuestion['field'] };
}

/** "All records", as one click. Whoever wants fewer adds conditions. */
export const ALL_RECORDS: FormField['linkChoices'] = { match: 'all', items: [] };
export const choiceOf = ({ linkChoices }: Pick<FormField, 'linkChoices'>): 'none' | 'all' | 'some' => (linkChoices === null ? 'none' : linkChoices.items.length === 0 ? 'all' : 'some');
/** Fields that can stand beside the name of a record. The server refuses others. */
export const besideFields = ({ fields, primaryFieldId }: Pick<TableDescription, 'fields' | 'primaryFieldId'>): FieldDescription[] =>
  fields.filter(({ id, type }) => id !== primaryFieldId && (NAMING_TYPES.has(type) || type === 'singleSelect'));
/** By link this is only asked once somebody has said which records may be chosen. */
export const needsChoice = (question: FormField, field: FieldDescription | undefined): boolean => question.asked && field?.type === 'link' && question.linkChoices === null;
export const filterOf = (filter: FormField['showIf']): FilterGroup | null => filter as FilterGroup | null;
const fieldsOf = (filter: FormField['showIf']): FieldId[] => conditionsIn(filterOf(filter)).map(({ fieldId }) => fieldId);
const usedBy = ({ showIf }: FormField): ReadonlySet<FieldId> => new Set(fieldsOf(showIf));
/** Questions whose condition looks at this one. */
export const waitingFor = (fields: Fields, id: FieldId): FormField[] => fields.filter((field) => usedBy(field).has(id));
/** The questions in another order. `before` null: at the end. `inTheWay`: a condition can only look at what comes before it, and these two would change places. */
export function movedQuestion(fields: Fields, id: FieldId, before: FieldId | null): { fields: Fields } | { inTheWay: { condition: FieldId; needs: FieldId } } {
  const one = fields.find((field) => field.fieldId === id);
  if (!one || id === before) return { fields };
  const rest = fields.filter((field) => field !== one);
  const at = before === null ? rest.length : rest.findIndex((field) => field.fieldId === before);
  const next = at < 0 ? fields : rest.toSpliced(at, 0, one);
  const places = new Map(next.map((field, index) => [field.fieldId, index]));
  for (const [index, field] of next.entries()) {
    for (const needs of usedBy(field)) if ((places.get(needs) ?? -1) > index) return { inTheWay: { condition: field.fieldId, needs } };
  }
  return { fields: next };
}
/** What keeps the form from being saved or from asking this. null: nothing. */
export function problemOf(fields: Fields, question: FormField, table: Pick<TableDescription, 'fields'>, base: Pick<BaseDescription, 'tables'>): string | null {
  const known = new Set(table.fields.map(({ id }) => id));
  const field = table.fields.find(({ id }) => id === question.fieldId);
  if (!field) return t('This field was deleted.');
  const before = new Set(fields.slice(0, fields.indexOf(question)).map(({ fieldId }) => fieldId));
  if ([...usedBy(question)].some((id) => !known.has(id) || !before.has(id))) return t('Its condition uses a question that is gone. Change the condition.');
  const linked = field.type === 'link' ? base.tables.find(({ id }) => id === field.options.tableId) : undefined;
  if (fieldsOf(question.linkChoices).some((id) => !linked?.fields.some((one) => one.id === id))) return t('The filter for its records uses a field that is gone. Change the filter.');
  if (question.linkShows && linked && !besideFields(linked).some(({ id }) => id === question.linkShows)) return t('The field that it shows beside the names is gone. Choose another one.');
  if ((field.type === 'singleSelect' || field.type === 'multiSelect') && field.options.options.length === 0) return t('This field has no options yet, so nobody is asked.');
  if (!question.asked && hasGoneOption(field, question.defaultValue)) return t('It writes an option that was deleted, so it writes nothing now. Choose another value.');
  return question.asked ? whyNotAsked(field) : null;
}
const hasGoneOption = (field: FieldDescription, value: unknown): boolean =>
  (field.type === 'singleSelect' || field.type === 'multiSelect') && [value ?? []].flat().some((id) => !field.options.options.some((option) => option.id === id));
/** The table as a condition of this question may use it: only what is asked or filled in before. */
export function tableBefore(table: TableDescription, fields: Fields, id: FieldId): TableDescription {
  const before = new Set(fields.slice(0, fields.findIndex(({ fieldId }) => fieldId === id)).map(({ fieldId }) => fieldId));
  return { ...table, fields: table.fields.filter((field) => before.has(field.id)) };
}
/** What a link does differently. `records`: fields whose linked records strangers can search. `leftOut`: questions they don't get.
 * `missing`: those of them that must be answered. With a condition only the server knows whether it could ever be asked, and says so. */
export function byLink({ fields, mayPrefill }: Pick<FormConfig, 'fields' | 'mayPrefill'>, table: Pick<TableDescription, 'fields'>, base: Pick<BaseDescription, 'tables'>): {
  records: { name: string; table: string; beside?: string }[]; renamed: string[]; leftOut: string[]; missing: string[];
} {
  const known = fields.flatMap((question) => { const field = table.fields.find(({ id }) => id === question.fieldId); return question.asked && field ? [{ question, field, name: question.label || field.name }] : []; });
  const isLeftOut = ({ question, field }: (typeof known)[number]): boolean => field.type === 'singleUser' || field.type === 'multiUser' || (field.type === 'link' && !question.linkChoices);
  return {
    records: known.flatMap((one) => (one.field.type === 'link' && !isLeftOut(one) ? [{ name: one.name, ...linkedTo(base, one.field.options.tableId, one.question.linkShows) }] : [])),
    renamed: mayPrefill ? known.filter((one) => one.question.label && !isLeftOut(one)).map(({ field }) => field.name) : [],
    leftOut: known.filter(isLeftOut).map(({ name }) => name), missing: known.filter((one) => one.question.required && !one.question.showIf && isLeftOut(one)).map(({ name }) => name),
  };
}
/** A new form asks for everything that can be asked, in the order of the table. */
export const newForm = (table: Pick<TableDescription, 'fields'>): FormConfig => ({
  title: '', intro: '', thanks: '', sendLabel: '', again: false, mayPrefill: false, fields: table.fields.filter((field) => whyNotAsked(field) === null).slice(0, 500).map(({ id }) => newQuestion(id)),
});
function linkedTo({ tables }: Pick<BaseDescription, 'tables'>, id: string, shows: FieldId | undefined): { table: string; beside?: string } {
  const table = tables.find((one) => one.id === id);
  const beside = table?.fields.find((field) => field.id === shows)?.name;
  return { table: table?.name ?? t('another table|shown'), ...(beside ? { beside } : {}) };
}
