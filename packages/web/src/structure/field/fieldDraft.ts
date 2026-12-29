import { t } from '@toastable/shared';
import type { BaseDescription, BodyInput, Field, FieldDefault, FieldDescription, FieldType, FilterGroup, Id, ResultFormat, TableDescription } from '@toastable/shared';
import { optionProblem, optionsFromLines } from '../settings/optionList.ts';

type FieldId = Id<'field'>;
type Stored<T extends FieldType> = Extract<Field, { type: T }>['options'];
/** Where a request differs from what is stored, or something can still be missing while someone chooses. */
interface Given {
  link: { tableId: Id<'table'> | null; single: boolean; /** Only counts when the link is new or goes to another table. */ withReverse: boolean };
  lookup: { linkFieldId: FieldId | null; targetFieldId: FieldId | null; filter: FilterGroup | null };
  rollup: Given['lookup'] & { formula: string; timeZone: string; format: ResultFormat | null };
  count: { linkFieldId: FieldId | null; filter: FilterGroup | null };
  formula: { formula: string; timeZone: string; format: ResultFormat | null };
}
export type OptionsOf<T extends FieldType> = T extends keyof Given ? Given[T] : Stored<T>;
export type Settings = { [T in FieldType]: { type: T; options: OptionsOf<T> } }[FieldType];
/** `default` undefined: the type is another one now, and the server says whether the default value fits it. */
export type FieldDraft = { name: string; description: string; default: FieldDefault | null | undefined } & Settings;
export interface Around { base: BaseDescription; table: TableDescription }

function settingsOf(field: FieldDescription): Settings {
  switch (field.type) {
    case 'link': { const { tableId, single, reverseFieldId } = field.options; return { type: 'link', options: { tableId, single, withReverse: reverseFieldId !== null } }; }
    case 'formula': { const { formula, timeZone, format = null } = field.options; return { type: 'formula', options: { formula, timeZone, format } }; }
    case 'rollup': {
      const { linkFieldId, targetFieldId, filter, formula, timeZone, format = null } = field.options;
      return { type: 'rollup', options: { linkFieldId, targetFieldId, filter, formula, timeZone, format } };
    }
    default: return { type: field.type, options: field.options } as Settings;
  }
}
export const draftOf = (field: FieldDescription): FieldDraft => ({ name: field.name, description: field.description, default: field.default ?? null, ...settingsOf(field) });

/** Where the settings of a type begin. */
function firstSettings(type: FieldType, { base, table }: Around): Settings {
  const links = table.fields.filter((field) => field.type === 'link');
  const linkFieldId = links[0]?.id ?? null;
  const linked = { linkFieldId, targetFieldId: linkFieldId && firstTarget(base, table, linkFieldId), filter: null };
  switch (type) {
    case 'longText': return { type, options: { rich: false } };
    case 'number': return { type, options: { precision: 0, allowNegative: true } };
    case 'currency': return { type, options: { precision: 2, symbol: '€' } };
    case 'percent': return { type, options: { precision: 0 } };
    case 'duration': return { type, options: { format: 'h:mm' } };
    case 'rating': return { type, options: { max: 5 } };
    case 'singleSelect': case 'multiSelect': return { type, options: { options: [] } };
    case 'date': return { type, options: { format: 'local' } };
    case 'dateTime': return { type, options: { format: 'local', hour12: false, timeZone: null } };
    case 'link': return { type, options: { tableId: null, single: false, withReverse: true } };
    case 'lookup': return { type, options: linked };
    case 'rollup': return { type, options: { ...linked, targetFieldId: null, formula: 'SUM(values)', timeZone: base.timeZone, format: null } };
    case 'count': return { type, options: { linkFieldId, filter: null } };
    case 'formula': return { type, options: { formula: '', timeZone: base.timeZone, format: null } };
    case 'button': return { type, options: { label: t('Open|verb'), color: 'blue', automationId: null } };
    case 'createdTime': return { type, options: { withTime: true } };
    case 'modifiedTime': return { type, options: { withTime: true, watchedFieldIds: null } };
    case 'modifiedBy': return { type, options: { watchedFieldIds: null } };
    default: return { type, options: {} } as Settings;
  }
}
/** The field that names the linked records, or the first one that can be shown. */
export function firstTarget(base: BaseDescription, table: TableDescription, linkFieldId: FieldId): FieldId | null {
  const linked = linkedTable(base, table, linkFieldId);
  return linked?.primaryFieldId ?? linked?.fields.find(({ type }) => type !== 'button')?.id ?? null;
}
export function linkedTable(base: BaseDescription, table: TableDescription, linkFieldId: FieldId | null): TableDescription | null {
  const link = table.fields.find(({ id }) => id === linkFieldId);
  return link?.type === 'link' ? base.tables.find(({ id }) => id === link.options.tableId) ?? null : null;
}

/** What these types have in common stays when one becomes another. */
const FAMILIES: readonly (readonly FieldType[])[] = [
  ['singleSelect', 'multiSelect'], ['number', 'currency', 'percent'], ['date', 'dateTime'], ['lookup', 'rollup', 'count'], ['createdTime', 'modifiedTime'], ['modifiedTime', 'modifiedBy'],
];
/** `saved`: the field as it is. Back to its type means back to its settings. */
export function withType(draft: FieldDraft, type: FieldType, saved: FieldDescription | null, around: Around): FieldDraft {
  if (type === draft.type) return draft;
  const { name, description } = draft;
  if (saved?.type === type) return { name, description, default: saved.default ?? null, ...settingsOf(saved) };
  const first = firstSettings(type, around);
  const isFamily = FAMILIES.some((family) => family.includes(type) && family.includes(draft.type));
  const kept = isFamily ? Object.fromEntries(Object.entries(draft.options).filter(([key]) => key in first.options)) : {};
  return { name, description, default: saved?.default ? undefined : null, type, options: { ...first.options, ...kept } } as FieldDraft;
}

export interface DraftProblem { at: 'name' | 'options'; message: string }
/** What the app can say without the server. null: it can be sent. */
export function problemIn(draft: FieldDraft): DraftProblem | null {
  const missing = (message: string): DraftProblem => ({ at: 'options', message });
  if (draft.name.trim() === '') return { at: 'name', message: t('Give the field a name.') };
  switch (draft.type) {
    case 'singleSelect': case 'multiSelect': { const problem = optionProblem(draft.options.options); return problem && missing(problem.message); }
    case 'currency': return draft.options.symbol.trim() === '' ? missing(t('Say which currency, for example € or USD.')) : null;
    case 'button':
      if (draft.options.label.trim() === '') return missing(t('Say what stands on the button.'));
      return draft.options.address?.formula.trim() === '' ? missing(t('Write a formula that gives the address.')) : null;
    case 'link': return draft.options.tableId ? null : missing(t('Choose the table to link to.'));
    case 'count': return draft.options.linkFieldId ? null : missing(t('Choose a link field.'));
    case 'modifiedTime': case 'modifiedBy': return draft.options.watchedFieldIds?.length === 0 ? missing(t('Choose at least one field to watch.')) : null;
    case 'lookup': case 'rollup':
      if (!draft.options.linkFieldId) return missing(t('Choose a link field.'));
      return draft.options.targetFieldId ? null : missing(t('Choose a field of the linked table.'));
    default: return null;
  }
}
/** With the options that stand in "several at once" and weren't added to the list yet. */
export function withLines(draft: FieldDraft, many: string | null): FieldDraft {
  if (many === null || (draft.type !== 'singleSelect' && draft.type !== 'multiSelect')) return draft;
  const { options } = draft.options;
  const added = optionsFromLines(many, options);
  return added.length > 0 ? { ...draft, options: { options: [...options, ...added] } } : draft;
}
/** The draft as the server takes it. */
export function requestOf(draft: FieldDraft): BodyInput<'createField'> {
  const { name, description, type } = draft;
  const options = draft.type === 'singleSelect' || draft.type === 'multiSelect'
    ? { options: draft.options.options.map((option) => ({ ...option, name: option.name.trim() })) } : draft.options;
  const begins = sentDefault(draft);
  return { name: name.trim(), description, type, options, ...(begins ? { default: begins } : {}) };
}
/** Without options that were taken out of the list after they were chosen here, and null for a choice that has nothing in it yet. */
export function sentDefault(draft: FieldDraft): FieldDefault | null | undefined {
  const { default: chosen } = draft;
  if (chosen?.is !== 'value') return chosen;
  if (draft.type !== 'singleSelect' && draft.type !== 'multiSelect') return chosen.value === null ? null : chosen;
  const left = [chosen.value ?? []].flat().filter((one) => draft.options.options.some(({ id }) => id === one));
  return left.length > 0 ? { is: 'value', value: draft.type === 'singleSelect' ? left[0] : left } : null;
}
/** Only name or description differ, so no value can be lost. */
export const isSameContent = (draft: FieldDraft, field: FieldDescription): boolean => {
  const saved = settingsOf(field);
  return draft.type === saved.type && JSON.stringify(requestOf(draft).options) === JSON.stringify(requestOf(draftOf(field)).options);
};
