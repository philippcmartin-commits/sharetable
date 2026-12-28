import { AppError, daySchema, isId, phrase, READ_ONLY_TYPES } from '@sharetable/shared';
import type { Field, IdKind, Said, StoredCell } from '@sharetable/shared';

const refuse = (message: Said): never => { throw new AppError('invalidValue', message); };
const MAX_TEXT = 100_000;
export const MAX_ITEMS = 5000;

/** Accepts "recX" and { id: "recX" }, which is the shape reading gives back. */
const idIn = <K extends IdKind>(kind: K, value: unknown, what: string): string => {
  const id = typeof value === 'object' && value !== null && 'id' in value ? value.id : value;
  return isId(kind, id) ? id : refuse(what);
};
const listOf = (value: unknown, one: (item: unknown) => string, most = MAX_ITEMS): string[] | null => {
  if (!Array.isArray(value)) return refuse(phrase('Expected a list'));
  if (value.length > most) return refuse(phrase('At most {most} entries', { most: String(MAX_ITEMS) }));
  const list = [...new Set(value.map(one))];
  return list.length > 0 ? list : null;
};
const numberIn = (value: unknown, min = -Infinity, max = Infinity): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return refuse(phrase('Expected a number'));
  if (value < min || value > max) {
    const ends = { min: String(min), max: String(max) };
    return refuse(min === -Infinity ? phrase('Expected a number up to {max}', ends) : max === Infinity ? phrase('Expected a number from {min}', ends) : phrase('Expected a number from {min} to {max}', ends));
  }
  return value;
};

/**
 * Checks a value from a request and gives it the stored shape. null, "" and [] clear the cell.
 * Only the shape is checked here. Whether a linked record, person or file exists and may be used is up to the caller.
 */
export function validateCell(field: Field, value: unknown): StoredCell {
  if (READ_ONLY_TYPES.has(field.type)) return refuse(phrase('This field is filled by the server'));
  if (value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) return null;
  switch (field.type) {
    case 'text': case 'longText': case 'url': case 'email': case 'phone':
      if (typeof value !== 'string') return refuse(phrase('Expected a text'));
      if (value.length > MAX_TEXT) return refuse(phrase('At most {most} characters', { most: String(MAX_TEXT) }));
      return field.type === 'longText' ? value : value.replace(/[\r\n]+/g, ' ');
    case 'number': return numberIn(value, field.options.allowNegative ? -Infinity : 0);
    case 'currency': case 'percent': case 'duration': return numberIn(value);
    case 'rating': {
      const stars = numberIn(value, 0, field.options.max);
      return Number.isInteger(stars) ? stars || null : refuse(phrase('Expected a whole number'));
    }
    case 'checkbox': return typeof value === 'boolean' ? value || null : refuse(phrase('Expected true or false'));
    case 'date': return daySchema.safeParse(value).success ? value as string : refuse(phrase('Expected a date like 2026-12-25'));
    case 'dateTime': {
      const at = instantFrom(value);
      return at === null ? refuse(phrase('Expected a time with its zone, like 2026-12-25T14:30:00Z')) : new Date(at).toISOString();
    }
    case 'singleSelect': return option(field, value);
    case 'multiSelect': return listOf(value, (item) => option(field, item)) as StoredCell;
    case 'singleUser': return idIn('user', value, phrase('Expected a person as an ID or { id }')) as StoredCell;
    case 'multiUser': return listOf(value, (item) => idIn('user', item, phrase('Expected a person as an ID or { id }'))) as StoredCell;
    case 'attachment': return listOf(value, (item) => idIn('attachment', item, phrase('Expected a file as an ID or { id }'))) as StoredCell;
    case 'link': {
      // How many it may be depends on the record, because the other side can have made more. See `writeCells`.
      const ids = listOf(value, (item) => idIn('record', item, phrase('Expected a record as an ID or { id }')), Infinity);
      return field.options.single && ids && ids.length > 1 ? refuse(phrase('This field takes one record')) : ids as StoredCell;
    }
    default: return refuse(phrase('This field cannot be written'));
  }
}
/** The day is in the years 0 to 9999 in every time zone, as for a date without a time. Others can't be shown everywhere. */
const [EARLIEST, LATEST] = [Date.parse('0000-01-02T00:00:00Z'), Date.parse('9999-12-31T00:00:00Z')];
/** Strict: 30 February is no date, and without "Z" or an offset the time could mean anything. */
export function instantFrom(value: unknown): number | null {
  if (typeof value !== 'string' || value.length > 40) return null;
  try {
    const ms = Temporal.Instant.from(value).epochMilliseconds;
    return ms >= EARLIEST && ms < LATEST ? ms : null;
  } catch { return null; }
}

/** An existing option by ID, { id } or { name }. A bare name needs "convertText", so a typing error is not mistaken for an ID. */
function option(field: Extract<Field, { type: 'singleSelect' | 'multiSelect' }>, value: unknown): `sel${string}` {
  const wanted = typeof value === 'object' && value !== null ? value as { id?: unknown; name?: unknown } : { id: value };
  const found = field.options.options.find((choice) => (wanted.id !== undefined ? choice.id === wanted.id : choice.name === wanted.name));
  return found?.id ?? refuse(phrase('This option does not exist'));
}
