import type { Field, FieldDefault, ParcelField, Said, SelectOption } from '@toastable/shared';
import { phrase, phraseCount, takesDefault, timeZoneSchema } from '@toastable/shared';
import type { Leftovers } from '../../data/moving/parcel/left.ts';
import { FreeNames } from '../../data/moving/unpack/names.ts';
import { quoted, sentences } from '../../language/said.ts';
import { ONE_ZONE } from '../zoneNote.ts';
import { COLORS, DAY_FORMATS, DURATIONS } from './assumptions.ts';
import type { BaserowField } from './assumptions.ts';
import { fieldId, optionId, tableId } from './ids.ts';

/**
 * Where the values of a field go. `cell`: into the cell. `text`: into the cell, as people read them. `shown`: it is worked out here, and theirs are only compared.
 * `record`: they say something about the record, such as when it was made.
 */
type Goes = 'cell' | 'text' | 'shown' | 'record';
export interface Content { type: Field['type']; options: unknown; goes: Goes; /** What is different here, for the report. */ note?: Said }
export interface PlannedField { there: BaserowField; field: ParcelField; goes: Goes }
const MOST_OPTIONS = 2000;
/** Room for a number behind it, if the name is there twice. */
const LONGEST_OPTION = 190;
const CURRENCY = /^\p{Sc}$/u;

export const cell = (type: Field['type'], options: unknown = {}, note?: Said): Content => ({ type, options, goes: 'cell', ...(note === undefined ? {} : { note }) });
export const asText = (note: Said): Content => ({ type: 'longText', options: { rich: false }, goes: 'text', note });

/** Numbers and times look alike in stored fields and in results. */
export function numberLook({ number_decimal_places: places, number_prefix: prefix, number_suffix: suffix }: BaserowField): { type: 'number' | 'currency'; options: Record<string, unknown>; note?: Said } {
  const precision = Math.min(8, Math.max(0, places ?? 0));
  const signs = [prefix, suffix].map((sign) => (sign ?? '').trim()).filter((sign) => sign !== '');
  const [sign] = signs;
  if (signs.length === 1 && CURRENCY.test(sign!)) return { type: 'currency', options: { precision, symbol: sign } };
  const without = signs.length === 0 ? null : signs.length === 1 ? phrase('The numbers stand here without “{sign}”', { sign: sign! }) : phrase('The numbers stand here without “{first}” and “{second}”', { first: sign!, second: signs[1]! });
  const cut = (places ?? 0) > 8 ? phrase('Numbers have at most 8 digits after the point here') : null;
  const note = without && cut ? sentences(without, cut) : without ?? cut;
  return { type: 'number', options: { precision }, ...(note === null ? {} : { note }) };
}
export function dateLook({ date_format: format, date_include_time: withTime, date_time_format: clock, date_force_timezone: zone }: BaserowField): { withTime: boolean; format: string; hour12: boolean; timeZone: string | null } {
  const known = timeZoneSchema.safeParse(zone);
  return { withTime: withTime ?? false, format: DAY_FORMATS[format ?? ''] ?? 'local', hour12: clock === '12', timeZone: known.success ? known.data : null };
}
export const durationLook = ({ duration_format: format }: BaserowField): 'h:mm' | 'h:mm:ss' | 'h:mm:ss.S' => DURATIONS[format ?? ''] ?? 'h:mm:ss';

/** The field here for one that holds its own values. null: it isn't one of those. A text says why there is none. `tables`: those that come along. */
export function storedContent(there: BaserowField, tables: ReadonlySet<number>): Content | string | null {
  switch (there.type) {
    case 'text': return cell('text');
    case 'long_text': return cell('longText', { rich: there.long_text_enable_rich_text ?? false });
    case 'url': case 'email': return cell(there.type);
    case 'phone_number': return cell('phone');
    case 'number': { const { type, options, note } = numberLook(there); return cell(type, type === 'number' ? { ...options, allowNegative: there.number_negative ?? true } : options, note); }
    case 'rating': return cell('rating', { max: Math.min(10, Math.max(1, there.max_value ?? 5)) });
    case 'boolean': return cell('checkbox');
    case 'date': { const { withTime, ...look } = dateLook(there); return withTime ? cell('dateTime', look, look.timeZone === null ? ONE_ZONE : undefined) : cell('date', { format: look.format }); }
    case 'duration': {
      const format = durationLook(there);
      return cell('duration', { format }, there.duration_format === format || /^h:mm:ss\.s$/.test(there.duration_format ?? '') ? undefined : phrase('Durations look like {format} here', { format }));
    }
    case 'single_select': case 'multiple_select': return choices(there);
    case 'ai': return there.ai_output_type === 'choice' ? withNote(choices(there), AI) : cell('longText', { rich: false }, AI);
    case 'multiple_collaborators': return cell('multiUser', { notify: false });
    case 'file': return cell('attachment');
    case 'uuid': return cell('text', {}, phrase('It keeps its values, but new records don’t get one by themselves'));
    case 'autonumber': return { type: 'autonumber', options: {}, goes: 'record' };
    case 'created_on': return moment(there, 'createdTime', {});
    case 'last_modified': return moment(there, 'modifiedTime', { watchedFieldIds: null });
    case 'created_by': return { type: 'createdBy', options: {}, goes: 'record' };
    case 'last_modified_by': return { type: 'modifiedBy', options: { watchedFieldIds: null }, goes: 'record' };
    case 'link_row': return link(there, tables);
    case 'password': return phrase('Passwords stay in Baserow. They were not even asked for');
    case 'button': return phrase('What a button does there can’t be read. Make a button here, with an automation');
    case 'form_view_edit_row': return phrase('It opens a form of Baserow');
    case 'formula': case 'lookup': case 'rollup': case 'count': return null;
    default: return asText(phrase('This type of field is not known here, so it holds the last values as text'));
  }
}
function moment(there: BaserowField, type: 'createdTime' | 'modifiedTime', more: object): Content {
  const { withTime, timeZone } = dateLook(there);
  return { type, options: { withTime, timeZone, ...more }, goes: 'record', ...(withTime && timeZone === null ? { note: ONE_ZONE } : {}) };
}
const AI = phrase('It keeps the last answers. No AI writes here by itself');
const withNote = (content: Content, note: Said): Content => ({ ...content, note: content.note === undefined ? note : sentences(content.note, note) });

function choices(there: BaserowField): Content {
  const options = there.select_options ?? [];
  if (options.length > MOST_OPTIONS) return asText(phrase('It is text, because it has more than {most} choices', { most: String(MOST_OPTIONS) }));
  const [names, renamed]: [FreeNames, string[]] = [new FreeNames(), []];
  const own = options.map(({ id, value, color }): SelectOption => {
    const name = names.take(value.slice(0, LONGEST_OPTION), 'Without a name'); // no text
    if (name !== value.trim()) renamed.push(value);
    return { id: optionId(id), name, color: COLORS.find(([word]) => color.includes(word))?.[1] ?? 'gray' };
  });
  return cell(there.type === 'multiple_select' ? 'multiSelect' : 'singleSelect', { options: own }, renamed.length > 0 ? renamedText(renamed) : undefined);
}
function renamedText(renamed: readonly string[]): Said {
  const names = quoted(renamed.slice(0, 5).map((name) => name.slice(0, 60)));
  return phraseCount(renamed.length, 'An option with an empty, too long or repeated name has another one now: {names}', '{count} options with an empty, too long or repeated name have another one now: {names}', { names });
}
function link({ id, link_row_table_id: target, link_row_related_field_id: related, link_row_multiple_relationships: several }: BaserowField, tables: ReadonlySet<number>): Content {
  if (target === null || !tables.has(target)) return asText(phrase('It leads to a table that did not come along, so it holds the names of the records as text'));
  const reverse = related === null || related === id ? null : related;
  const side = reverse === null || id < reverse ? 'from' : 'to';
  return cell('link', { tableId: tableId(target), reverseFieldId: reverse === null ? null : fieldId(reverse), side, single: several === false });
}

/** Without what the planning knows about a field besides. */
export function planned(there: BaserowField, { type, options, goes, note }: Content, where: string, left: Leftovers): PlannedField {
  if (note !== undefined) left.add({ where, what: there.formula === null ? 'field' : 'formula', how: 'changed', why: note, original: originalOf(there) });
  const begins = goes === 'cell' ? defaultOf(there, type) : undefined;
  return { there, goes, field: { id: fieldId(there.id), name: there.name, description: (there.description ?? '').slice(0, 20_000), type, options, ...(begins ? { default: begins } : {}), compare: goes === 'shown' } };
}
/** Only of the types that say it. Unpacking checks it like any other, and says if it doesn't fit. */
function defaultOf(there: BaserowField, type: Field['type']): FieldDefault | undefined {
  const value = {
    text: there.text_default, number: there.number_default && Number(there.number_default), boolean: there.boolean_default,
    single_select: there.single_select_default === null ? null : optionId(there.single_select_default), multiple_select: there.multiple_select_default?.map(optionId),
  }[there.type];
  const isNothing = value === undefined || value === null || value === '' || value === false || (Array.isArray(value) && value.length === 0);
  return isNothing || !takesDefault(type) || type === 'longText' ? undefined : { is: 'value', value };
}
const SAYS_NOTHING: ReadonlySet<string> = new Set(['id', 'name', 'order', 'primary', 'select_options']);
/** How it was there, as far as it says something. */
export const originalOf = (there: BaserowField): string => JSON.stringify(Object.fromEntries(Object.entries(there).filter(([name, value]) => value !== null && value !== '' && !SAYS_NOTHING.has(name))));
