import type { Field, FieldType, ScriptField, ScriptTable } from '../../../../shared/src/index.ts';

/** The names and options that scripts for tables know. This is the only place that translates ours into them. */
interface PublicType { type: string; options: Record<string, unknown> | null }
type Options<T extends FieldType> = Extract<Field, { type: T }>['options'];
type DateFormat = Options<'date'>['format'];
type Format = NonNullable<Options<'formula'>['format']>;

const DATE_FORMATS: Record<DateFormat, string> = { iso: 'YYYY-MM-DD', local: 'l', friendly: 'LL', us: 'M/D/YYYY', european: 'D/M/YYYY' };
const dateFormat = (name: DateFormat): object => ({ name, format: DATE_FORMATS[name] });
const timeFormat = (hour12: boolean): object => (hour12 ? { name: '12hour', format: 'h:mma' } : { name: '24hour', format: 'HH:mm' });
const day = (format: DateFormat): PublicType => ({ type: 'date', options: { dateFormat: dateFormat(format) } });
const time = (format: DateFormat, hour12: boolean, timeZone: string): PublicType =>
  ({ type: 'dateTime', options: { dateFormat: dateFormat(format), timeFormat: timeFormat(hour12), timeZone } });
const moment = (withTime: boolean, zone: string): PublicType => (withTime ? time('iso', false, zone) : day('iso'));
const plain = (type: string): PublicType => ({ type, options: null });
const choices = (type: string, { options }: Options<'singleSelect'>): PublicType =>
  ({ type, options: { choices: options.map(({ id, name, color }) => ({ id, name, color })) } });

type WithFormat = { [T in Format['type']]: (options: Extract<Format, { type: T }>['options'], zone: string) => PublicType };
/** Fields of these types and results of formulas that look like them. */
const FORMATTED: WithFormat = {
  number: ({ precision }) => ({ type: 'number', options: { precision } }),
  currency: ({ precision, symbol }) => ({ type: 'currency', options: { precision, symbol } }),
  percent: ({ precision }) => ({ type: 'percent', options: { precision } }),
  duration: ({ format }) => ({ type: 'duration', options: { durationFormat: format } }),
  date: ({ format }) => day(format),
  dateTime: ({ format, hour12 }, zone) => time(format, hour12, zone),
};
const RESULTS: Record<Options<'formula'>['result'], { formats: readonly Format['type'][]; type: (zone: string) => PublicType }> = {
  text: { formats: [], type: () => plain('singleLineText') },
  number: { formats: ['number', 'currency', 'percent', 'duration'], type: () => ({ type: 'number', options: { precision: 8 } }) },
  checkbox: { formats: [], type: () => plain('checkbox') },
  date: { formats: ['date'], type: () => day('iso') },
  dateTime: { formats: ['dateTime'], type: (zone) => time('iso', false, zone) },
  list: { formats: [], type: () => plain('singleLineText') },
};
/** The format stays when the formula changes, so it only counts if it fits the result. */
function resultOf({ result, format, timeZone }: Pick<Options<'formula'>, 'result' | 'format' | 'timeZone'>): PublicType {
  const known = RESULTS[result];
  if (!format || !known.formats.includes(format.type)) return known.type(timeZone);
  return (FORMATTED[format.type] as (options: unknown, zone: string) => PublicType)(format.options, timeZone);
}

/** What a field needs to know: is another one still there, what does a lookup show in the end, and the zone for times that have none of their own. */
export interface Around { timeZone: string; field(id: string): ScriptField | undefined }
export function around(tables: readonly ScriptTable[], timeZone: string): Around {
  const all = new Map(tables.flatMap((table) => table.fields.map((field) => [field.id as string, field])));
  return { timeZone, field: (id) => all.get(id) };
}
const REFERENCES = /\{(fld[A-Za-z0-9]+)\}/g;
const referencesIn = (formula: string): string[] => [...new Set([...formula.matchAll(REFERENCES)].map((found) => found[1] ?? ''))];

function shownBy(options: Options<'lookup'>, { field }: Around): ScriptField | undefined {
  let shown = field(options.targetFieldId);
  for (let depth = 0; shown?.type === 'lookup' && depth < 20; depth += 1) shown = field((shown.options as Options<'lookup'>).targetFieldId);
  return shown?.type === 'lookup' ? undefined : shown;
}

const TRANSLATED: { [T in FieldType]: (options: Options<T>, around: Around) => PublicType } = {
  text: () => plain('singleLineText'),
  longText: ({ rich }) => plain(rich ? 'richText' : 'multilineText'),
  number: (options) => FORMATTED.number(options, ''),
  currency: (options) => FORMATTED.currency(options, ''),
  percent: (options) => FORMATTED.percent(options, ''),
  duration: (options) => FORMATTED.duration(options, ''),
  rating: ({ max }) => ({ type: 'rating', options: { max } }),
  checkbox: () => plain('checkbox'),
  singleSelect: (options) => choices('singleSelect', options),
  multiSelect: (options) => choices('multipleSelects', options),
  date: ({ format }) => day(format),
  dateTime: ({ format, hour12, timeZone }, others) => time(format, hour12, timeZone ?? others.timeZone),
  singleUser: () => plain('singleCollaborator'),
  multiUser: () => plain('multipleCollaborators'),
  attachment: () => plain('multipleAttachments'),
  url: () => plain('url'),
  email: () => plain('email'),
  phone: () => plain('phoneNumber'),
  link: ({ tableId, reverseFieldId, single }) => ({
    type: 'multipleRecordLinks',
    options: { linkedTableId: tableId, ...(reverseFieldId ? { inverseLinkFieldId: reverseFieldId } : {}), prefersSingleRecordLink: single, isReversed: false },
  }),
  lookup: (options, others) => {
    const shown = others.field(options.linkFieldId) ? shownBy(options, others) : undefined;
    return {
      type: 'multipleLookupValues',
      options: {
        recordLinkFieldId: options.linkFieldId, fieldIdInLinkedTable: options.targetFieldId, isValid: shown !== undefined,
        result: shown ? publicType(shown, others) : null,
      },
    };
  },
  rollup: (options, { field }) => {
    const isValid = field(options.linkFieldId) !== undefined && field(options.targetFieldId) !== undefined;
    return {
      type: 'rollup',
      options: {
        recordLinkFieldId: options.linkFieldId, fieldIdInLinkedTable: options.targetFieldId, isValid,
        referencedFieldIds: [options.linkFieldId], result: isValid ? resultOf(options) : null,
      },
    };
  },
  count: ({ linkFieldId }, { field }) => {
    const isValid = field(linkFieldId) !== undefined;
    return { type: 'count', options: { recordLinkFieldId: linkFieldId, isValid, result: isValid ? { type: 'number', options: { precision: 0 } } : null } };
  },
  formula: (options, { field }) => {
    const referencedFieldIds = referencesIn(options.formula);
    const isValid = referencedFieldIds.every((id) => field(id) !== undefined);
    return { type: 'formula', options: { isValid, referencedFieldIds, result: isValid ? resultOf(options) : null } };
  },
  autonumber: () => plain('autoNumber'),
  button: () => plain('button'),
  createdTime: ({ withTime, timeZone }, others) => ({ type: 'createdTime', options: { result: moment(withTime, timeZone ?? others.timeZone) } }),
  modifiedTime: ({ withTime, watchedFieldIds, timeZone }, others) =>
    ({ type: 'lastModifiedTime', options: { isValid: true, referencedFieldIds: watchedFieldIds ?? [], result: moment(withTime, timeZone ?? others.timeZone) } }),
  createdBy: () => plain('createdBy'),
  modifiedBy: () => plain('lastModifiedBy'),
};
export function publicType(field: ScriptField, others: Around): PublicType {
  return (TRANSLATED[field.type] as (options: unknown, around: Around) => PublicType)(field.options, others);
}

const WRITABLE: Record<FieldType, boolean> = {
  text: true, longText: true, number: true, currency: true, percent: true, duration: true, rating: true, checkbox: true, singleSelect: true, multiSelect: true,
  date: true, dateTime: true, singleUser: true, multiUser: true, attachment: true, url: true, email: true, phone: true, link: true,
  lookup: false, rollup: false, count: false, formula: false, autonumber: false, button: false, createdTime: false, modifiedTime: false, createdBy: false, modifiedBy: false,
};
/** The server fills it, so a script can only read it. */
export const isComputed = (type: FieldType): boolean => !WRITABLE[type];
