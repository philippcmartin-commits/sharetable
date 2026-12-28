import { AppError, daySchema, isId, phrase } from '@sharetable/shared';
import type { Field, Id, Said, StoredCell } from '@sharetable/shared';
import type { CellContext } from './context.ts';
import { MAX_ITEMS, instantFrom, validateCell } from './validate.ts';

/** Finding things by the text people write. Only finds what the acting person may see. */
export interface TextLookups {
  /** By email address, name or ID. null: nobody, or several with this name. */ user(text: string): Id<'user'> | null;
  /** By exact name. null: no record, or several with this name. */ record(tableId: Id<'table'>, name: string): Id<'record'> | null;
}
/** `newOptions`: names a select field doesn't have yet. The caller adds them if the person may change fields, and converts again. */
type Converted = { cell: StoredCell } | { newOptions: string[] };

export const NOBODY = phrase('No single person has this name or address');
const refuse = (message: Said): never => { throw new AppError('invalidValue', message); };

/** Longer than any number, date or time that is written out, and short enough for every pattern below. */
const MAX_PLAIN = 400;
const SPACES = /\s*/y;
const QUOTED = /"([^"]*(?:""[^"]*)*)"[^\S\r\n]*(?=[,\r\n]|$)/y;
const UNQUOTED = /[^,\r\n]*/y;
/** Splits at commas and line breaks. An entry in double quotes may contain them, and "" stands for one quote. */
export function splitList(text: string): string[] {
  const parts = new Set<string>();
  for (let at = 0; at < text.length; at += 1) {
    const read = (pattern: RegExp): RegExpExecArray | null => { pattern.lastIndex = at; const match = pattern.exec(text); if (match) at = pattern.lastIndex; return match; };
    read(SPACES);
    const quoted = read(QUOTED);
    const part = (quoted ? (quoted[1] ?? '').replaceAll('""', '"') : read(UNQUOTED)?.[0] ?? '').trim();
    if (part === '') continue;
    parts.add(part);
    if (parts.size > MAX_ITEMS) return refuse(phrase('At most {most} entries', { most: String(MAX_ITEMS) }));
  }
  return [...parts];
}

/** "1,234.50", "-3" and "1234.5". The comma only counts as a separator of thousands, so "1,5" is refused and not read as 15. */
function numberFrom(text: string): number {
  const plain = text.trim();
  if (!/^[-+]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/.test(plain) || !/\d/.test(plain)) return refuse(phrase('This text is not a number'));
  return Number(plain.replaceAll(',', ''));
}
function durationFrom(text: string): number {
  const match = /^(-?)(\d+):([0-5]?\d)(?::([0-5]?\d(?:\.\d+)?))?$/.exec(text.trim());
  if (!match) return refuse(phrase('Expected a duration like 1:30'));
  const seconds = Number(match[2]) * 3600 + Number(match[3]) * 60 + Number(match[4] ?? 0);
  return match[1] ? -seconds : seconds;
}
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/** ISO always, 12/25/2026 or 25/12/2026 only as the field shows its dates. */
function dayFrom(text: string, format: string): string {
  const built = (year: string, month: number, day: string): string => `${year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`;
  const slashes = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(text);
  const words = /^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})$/i.exec(text);
  let day = text;
  if (slashes && format === 'us') day = built(slashes[3] ?? '', Number(slashes[1]), slashes[2] ?? '');
  else if (slashes && format === 'european') day = built(slashes[3] ?? '', Number(slashes[2]), slashes[1] ?? '');
  else if (words) day = built(words[3] ?? '', MONTHS.findIndex((month) => month.startsWith((words[1] ?? '').toLowerCase())) + 1, words[2] ?? '');
  return daySchema.safeParse(day).success ? day : refuse(phrase('This text is not a date in the format of the field'));
}
function timeFrom(text: string, format: string, zone: string): string {
  const exact = instantFrom(text);
  if (exact !== null) return new Date(exact).toISOString();
  const match = /[ T](\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d{1,3})?))?\s*(am|pm)?$/i.exec(text);
  const day = dayFrom(text.slice(0, match?.index).trim(), format);
  let hour = Number(match?.[1] ?? 0);
  const half = match?.[4]?.toLowerCase();
  if (half && (hour < 1 || hour > 12)) return refuse(phrase('This text is not a time'));
  if (half) hour = (hour % 12) + (half === 'pm' ? 12 : 0);
  try {
    const at = Temporal.PlainDateTime.from(`${day}T${String(hour).padStart(2, '0')}:${match?.[2] ?? '00'}:${match?.[3] ?? '00'}`, { overflow: 'reject' });
    return new Date(at.toZonedDateTime(zone).epochMilliseconds).toISOString();
  } catch { return refuse(phrase('This text is not a time')); }
}

/**
 * Turns what people paste, import or an automation writes into a cell: text into options, links, people, dates and numbers,
 * a list with one entry into a single value, and any value into text for a text field.
 */
export function convertToCell(field: Field, value: unknown, context: CellContext, find: TextLookups): Converted {
  if (Array.isArray(value) && !['multiSelect', 'multiUser', 'link', 'attachment'].includes(field.type)) {
    if (['text', 'longText'].includes(field.type)) return { cell: validateCell(field, value.map(plainText).filter((part) => part !== '').join(', ')) };
    if (value.length > 1) return refuse(phrase('This field takes one value, not a list'));
    return convertToCell(field, value[0] ?? null, context, find);
  }
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) return { cell: validateCell(field, null) };
  switch (field.type) {
    case 'text': case 'longText': case 'url': case 'email': case 'phone': return { cell: validateCell(field, plainText(value)) };
    case 'singleSelect': case 'multiSelect': {
      const wanted = field.type === 'singleSelect' ? [plainName(value)] : (Array.isArray(value) ? value.map(plainName) : typeof value === 'string' && !byName(field, value) ? splitList(value) : [plainName(value)]);
      const names = wanted.filter((name) => name !== '');
      const missing = [...new Set(names.filter((name) => !byName(field, name)))];
      if (missing.length > 0) return missing.every((name) => name.length <= 200) ? { newOptions: missing } : refuse(phrase('An option has at most 200 characters'));
      const ids = names.map((name) => byName(field, name)?.id ?? '');
      return { cell: validateCell(field, field.type === 'singleSelect' ? ids[0] ?? null : ids) };
    }
    case 'singleUser': case 'multiUser': {
      const parts = Array.isArray(value) ? value : field.type === 'multiUser' && typeof value === 'string' ? splitList(value) : [value];
      const ids = parts.map((part) => (typeof part !== 'string' || isId('user', part) ? part : find.user(part) ?? refuse(NOBODY)));
      return { cell: validateCell(field, field.type === 'singleUser' ? ids[0] : ids) };
    }
    case 'link': {
      const { tableId } = field.options;
      const byText = (part: unknown): unknown => (typeof part !== 'string' || isId('record', part) ? part : find.record(tableId, part) ?? refuse(phrase('No single record has this name')));
      if (typeof value !== 'string') return { cell: validateCell(field, Array.isArray(value) ? value.map(byText) : [value]) };
      const whole = isId('record', value) ? value : find.record(tableId, value);
      return { cell: validateCell(field, whole ? [whole] : splitList(value).map(byText)) };
    }
    default:
  }
  if (typeof value !== 'string') {
    if (field.type === 'checkbox' && (value === 0 || value === 1)) return { cell: validateCell(field, value === 1) };
    return { cell: validateCell(field, value) };
  }
  const text = value.trim();
  if (text.length > MAX_PLAIN) return refuse(phrase('This text is too long for this field'));
  switch (field.type) {
    case 'number': case 'rating': return { cell: validateCell(field, numberFrom(text)) };
    case 'currency': return { cell: validateCell(field, numberFrom(text.replace(field.options.symbol, '').replace(/^-\s+/, '-'))) };
    // People write 50 or 50% and mean the same. Stored is 0.5.
    case 'percent': return { cell: validateCell(field, Number((numberFrom(text.endsWith('%') ? text.slice(0, -1) : text) / 100).toPrecision(15))) };
    case 'duration': return { cell: validateCell(field, text.includes(':') ? durationFrom(text) : numberFrom(text)) };
    case 'checkbox': {
      if (/^(true|yes|checked|1|x)$/i.test(text)) return { cell: true };
      return /^(false|no|unchecked|0)$/i.test(text) ? { cell: null } : refuse(phrase('Expected yes or no'));
    }
    case 'date': return { cell: validateCell(field, dayFrom(text, field.options.format)) };
    case 'dateTime': return { cell: timeFrom(text, field.options.format, field.options.timeZone ?? context.timeZone) };
    default: return { cell: validateCell(field, value) };
  }
}

type SelectField = Extract<Field, { type: 'singleSelect' | 'multiSelect' }>;
type Options = SelectField['options']['options'];
/** One pasted list can name thousands of options, so they are only gone through once. The options of a field are never changed in place. */
const optionsByName = new WeakMap<Options, { exact: Map<string, Options[number]>; anyCase: Map<string, Options[number]> }>();
/** By ID or exact name first, then without looking at upper and lower case. */
function byName({ options: { options } }: SelectField, name: string): Options[number] | undefined {
  let known = optionsByName.get(options);
  if (!known) {
    optionsByName.set(options, known = { exact: new Map(), anyCase: new Map() });
    for (const option of options) {
      for (const key of [option.id, option.name]) if (!known.exact.has(key)) known.exact.set(key, option);
      const lower = option.name.toLowerCase();
      if (!known.anyCase.has(lower)) known.anyCase.set(lower, option);
    }
  }
  return known.exact.get(name) ?? known.anyCase.get(name.toLowerCase());
}
/** Name of a value read before: { id, name }, or the value itself. */
function plainText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'object') {
    if ('name' in value) return plainText(value.name);
    if ('filename' in value) return plainText(value.filename);
    if ('value' in value) return Array.isArray(value.value) ? value.value.map(plainText).join(', ') : plainText(value.value);
  }
  return refuse(phrase('This value cannot become a text'));
}
const plainName = (value: unknown): string => plainText(value).trim();
