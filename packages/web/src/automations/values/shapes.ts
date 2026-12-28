import { t } from '@sharetable/shared';
import type { BaseDescription, FieldDescription, Id } from '@sharetable/shared';
import { lookOf, shownBy } from '../../fields/look.ts';

/** What kind of value something is, as far as the editor can know it before a run. */
export type Shape =
  | { is: 'text' | 'number' | 'yesNo' | 'day' | 'moment' | 'file' | 'unknown' }
  /** An option of this field. */ | { is: 'option'; fieldId: Id<'field'> }
  | { is: 'person'; /** Who started it is known with the address. */ email?: boolean }
  /** `all`: with its cells. `name`: from a link field, which only knows the name. `id`: nothing else. */
  | { is: 'record'; tableId: Id<'table'> | null; has: 'all' | 'name' | 'id' }
  | { is: 'list'; of: Shape };
export type Base = Pick<BaseDescription, 'tables' | 'timeZone'>;

export const UNKNOWN: Shape = { is: 'unknown' };
export const TEXT: Shape = { is: 'text' };
export const NUMBER: Shape = { is: 'number' };
export const listOf = (of: Shape): Shape => ({ is: 'list', of });
/** A list in a list is one list wherever it is written or compared. */
export const itemOf = (shape: Shape): Shape => (shape.is === 'list' ? itemOf(shape.of) : shape);

const MANY: ReadonlySet<string> = new Set(['multiSelect', 'multiUser', 'attachment', 'link', 'lookup']);
/** What a cell of this field holds. */
export function shapeOfField(field: FieldDescription, base: Base): Shape {
  const one = oneOf(field, base);
  const isMany = MANY.has(field.type) || ((field.type === 'formula' || field.type === 'rollup') && field.options.result === 'list');
  return isMany ? listOf(one) : one;
}
function oneOf(field: FieldDescription, base: Base, depth = 0): Shape {
  if (field.type === 'lookup') { const target = shownBy(field, base); return target && depth < 10 ? oneOf(target, base, depth + 1) : UNKNOWN; }
  if (field.type === 'link') return { is: 'record', tableId: field.options.tableId, has: 'name' };
  const look = lookOf(field, base);
  switch (look.as) {
    case 'number': case 'currency': case 'percent': case 'duration': case 'rating': return NUMBER;
    case 'checkbox': return { is: 'yesNo' };
    case 'date': return { is: look.timeZone === undefined ? 'day' : 'moment' };
    case 'dateTime': return { is: 'moment' };
    case 'option': return { is: 'option', fieldId: field.id };
    case 'user': return { is: 'person' };
    case 'file': return { is: 'file' };
    case 'button': return UNKNOWN;
    default: return TEXT;
  }
}

/** One thing that can be taken out of a value. `path`: how to get there. */
export interface Part { path: string[]; name: string; shape: Shape; /** For the picture beside it. */ field?: FieldDescription }
/** What is inside a value. Nothing, if it is a plain one. */
export function partsOf(shape: Shape, base: Base): Part[] {
  switch (shape.is) {
    case 'person': return [{ path: ['name'], name: t('Name'), shape: TEXT }, ...(shape.email ? [{ path: ['email'], name: t('Email'), shape: TEXT }] : [])];
    case 'file': return [{ path: ['filename'], name: t('Name of the file'), shape: TEXT }, { path: ['url'], name: t('Address of the file'), shape: TEXT }];
    case 'record': {
      const id: Part = { path: ['id'], name: t('Record ID'), shape: { is: 'record', tableId: shape.tableId, has: 'id' } };
      if (shape.has === 'id') return [];
      if (shape.has === 'name') return [{ path: ['name'], name: t('Name'), shape: TEXT }, id];
      const fields = base.tables.find((table) => table.id === shape.tableId)?.fields.filter(({ type }) => type !== 'button') ?? [];
      return [...fields.map((field): Part => ({ path: ['cells', field.id], name: field.name, shape: shapeOfField(field, base), field })), id, { path: ['url'], name: t('Link to the record'),
        shape: TEXT }];
    }
    default: return [];
  }
}
/** The kind of value at the end of a path. A list is asked for a place ("0"), or each of its entries for the rest. null: there is no such thing. */
export function shapeAt(shape: Shape, path: readonly string[], base: Base): Shape | null {
  const [key, ...rest] = path;
  if (key === undefined) return shape;
  if (shape.is === 'unknown') return shape;
  if (shape.is === 'list') {
    if (/^\d+$/.test(key)) return shapeAt(shape.of, rest, base);
    const each = shapeAt(shape.of, path, base);
    return each && listOf(each);
  }
  const part = partsOf(shape, base).find((one) => one.path.every((step, index) => step === path[index]));
  if (part) return shapeAt(part.shape, path.slice(part.path.length), base);
  // An option or a person has more in it than is offered here. A record has nothing but this, so what is missing was deleted.
  return shape.is === 'record' ? null : UNKNOWN;
}
