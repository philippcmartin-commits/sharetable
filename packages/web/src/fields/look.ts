import type { BaseDescription, CellError, Field, FieldDescription, Id, ReadCell, ReadLookup, ResultFormat, Scalar, ReadSelect, ReadUser, ReadLink, ReadAttachment } from '@sharetable/shared';

type DateFormat = Extract<Field, { type: 'date' }>['options']['format'];
/** How one value is drawn, whatever field it comes from. A lookup looks like the field it looks at, a formula like its result. */
export type Look =
  | { as: 'text'; /** Nobody typed it here, so an address in it leads somewhere. */ isFound?: true } | { as: 'url' | 'email' | 'phone' | 'checkbox' | 'option' | 'user' | 'record' | 'file' } | { as: 'longText'; rich: boolean }
  | { as: 'number'; /** null: as many digits as it has. */ precision: number | null } | { as: 'currency'; precision: number; symbol: string } | { as: 'percent'; precision: number }
  | { as: 'duration'; format: 'h:mm' | 'h:mm:ss' | 'h:mm:ss.S' } | { as: 'rating'; max: number }
  | { as: 'date'; format: DateFormat; /** The value is a moment (ISO, UTC). Its day in this time zone is meant. */ timeZone?: string } | { as: 'dateTime'; format: DateFormat; hour12: boolean; timeZone: string }
  | { as: 'button'; label: string; color: string };
/** One value of a cell. Selects, people, records and files are objects with an ID. */
export type Item = Scalar | CellError | ReadSelect | ReadUser | ReadLink | ReadAttachment;

export const isCellError = (value: unknown): value is CellError => typeof value === 'object' && value !== null && 'error' in value;
const isLookup = (value: unknown): value is ReadLookup => typeof value === 'object' && value !== null && 'linkedRecordId' in value;
/** Everything in a cell as a flat list, also what lookups of lookups found. An empty cell has nothing in it. */
export function itemsOf(value: ReadCell | undefined): Item[] {
  if (value === null || value === undefined || value === '' || value === false) return [];
  if (!Array.isArray(value)) return [value as Item];
  return (value as readonly (Item | ReadLookup)[]).flatMap((item) => (isLookup(item) ? itemsOf(item.value) : [item]));
}

const ofResult = (result: string, format: ResultFormat | undefined | null, timeZone: string): Look => {
  // A format for another type of result does nothing.
  switch (result) {
    case 'number':
      if (format && format.type !== 'date' && format.type !== 'dateTime') return { as: format.type, ...format.options } as Look;
      return { as: 'number', precision: null };
    case 'checkbox': return { as: 'checkbox' };
    case 'date': return { as: 'date', format: format?.type === 'date' ? format.options.format : 'local' };
    case 'dateTime': return { as: 'dateTime', timeZone, ...(format?.type === 'dateTime' ? format.options : { format: 'local', hour12: false }) };
    default: return { as: 'text', isFound: true };
  }
};
/** `base` is asked for the field that a lookup looks at. */
export function lookOf(field: Field & Pick<FieldDescription, 'shows'>, base: Pick<BaseDescription, 'timeZone' | 'tables'>, depth = 0): Look {
  switch (field.type) {
    case 'text': case 'url': case 'email': case 'phone': case 'checkbox': return { as: field.type };
    case 'longText': return { as: 'longText', rich: field.options.rich };
    case 'number': return { as: 'number', precision: field.options.precision };
    case 'currency': return { as: 'currency', ...field.options };
    case 'percent': return { as: 'percent', ...field.options };
    case 'duration': return { as: 'duration', ...field.options };
    case 'rating': return { as: 'rating', ...field.options };
    case 'count': case 'autonumber': return { as: 'number', precision: 0 };
    case 'date': return { as: 'date', ...field.options };
    case 'dateTime': return { as: 'dateTime', ...field.options, timeZone: field.options.timeZone ?? base.timeZone };
    case 'createdTime': case 'modifiedTime':
      // Without the time it is still a moment, and the day depends on the time zone.
      return field.options.withTime ? { as: 'dateTime', format: 'local', hour12: false, timeZone: base.timeZone } : { as: 'date', format: 'local', timeZone: base.timeZone };
    case 'singleSelect': case 'multiSelect': return { as: 'option' };
    case 'singleUser': case 'multiUser': case 'createdBy': case 'modifiedBy': return { as: 'user' };
    case 'attachment': return { as: 'file' };
    case 'link': return { as: 'record' };
    case 'button': return { as: 'button', label: field.options.label, color: field.options.color };
    case 'formula': case 'rollup': return ofResult(field.options.result, field.options.format, field.options.timeZone);
    case 'lookup': {
      const target = shownBy(field, base);
      const look: Look = target && depth < 10 ? lookOf(target, base, depth + 1) : { as: 'text' };
      return look.as === 'text' ? { as: 'text', isFound: true } : look;
    }
  }
}
/** The field that a lookup looks at. One of a table that isn't open here is only described as far as its look goes. null: deleted, or no lookup. */
export function shownBy(field: Field & Pick<FieldDescription, 'shows'>, base: Pick<BaseDescription, 'tables'>): FieldDescription | null {
  if (field.type !== 'lookup') return null;
  return fieldIn(base, field.options.targetFieldId) ?? (field.shows ? { ...field.shows, access: 'readOnly', revision: '' } : null);
}
export function fieldIn(base: Pick<BaseDescription, 'tables'>, fieldId: Id<'field'>): FieldDescription | null {
  for (const table of base.tables) {
    const found = table.fields.find((field) => field.id === fieldId);
    if (found) return found;
  }
  return null;
}
/** Numbers stand on the right, so their digits are below each other. */
export const isNumeric = (look: Look): boolean => look.as === 'number' || look.as === 'currency' || look.as === 'percent' || look.as === 'duration';
