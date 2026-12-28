import type { StoredCell, StoredRecord } from '../model/cells.ts';
import type { Field, FieldType, ResultFormat } from '../model/fields.ts';
import type { Id } from '../model/ids.ts';
import type { ResultType } from '../model/operators.ts';

/** What is needed besides the cell to show, compare or filter it. Built once per request or transaction. */
export interface CellContext {
  field(id: Id<'field'>): Field | undefined;
  /** Name of a linked record. Empty when the reader may not see it. */ linkName(id: Id<'record'>): string;
  user(id: Id<'user'>): { name: string } | undefined;
  file(id: Id<'attachment'>): { filename: string; mediaType: string; size: number } | undefined;
  /** Of the base. Used where a field has no time zone of its own. */ timeZone: string;
}

/** The value of a field, wherever it is kept: in the cells or, for created, modified and number, on the record. */
export function cellOf(record: StoredRecord, field: Field): StoredCell {
  switch (field.type) {
    case 'autonumber': return record.number;
    case 'createdTime': return record.createdAt;
    case 'createdBy': return record.createdBy;
    case 'modifiedTime': return field.options.watchedFieldIds ? record.cells[field.id] ?? null : record.modifiedAt;
    case 'modifiedBy': return field.options.watchedFieldIds ? record.cells[field.id] ?? null : record.modifiedBy;
    default: return record.cells[field.id] ?? null;
  }
}

export const isCellError = (value: unknown): value is { error: string; message: string } => typeof value === 'object' && value !== null && !Array.isArray(value) && 'error' in value;
export const isEmptyCell = (cell: unknown): boolean => cell === null || cell === undefined || cell === '' || (Array.isArray(cell) && cell.length === 0);

/** A lookup shows its target field; a lookup of a lookup the last one. undefined: the target was deleted. */
export function shownField(field: Field, context: Pick<CellContext, 'field'>): Field | undefined {
  let current: Field | undefined = field;
  for (let depth = 0; current?.type === 'lookup' && depth < 20; depth += 1) current = context.field(current.options.targetFieldId);
  return current?.type === 'lookup' ? undefined : current;
}

const FORMATS: Partial<Record<ResultType, readonly ResultFormat['type'][]>> = { number: ['number', 'currency', 'percent', 'duration'], date: ['date'], dateTime: ['dateTime'] };
/** Like `shownField`, for showing a value: a result with a format looks like a field of that type. */
export function lookOf(field: Field, context: Pick<CellContext, 'field'>): Field | undefined {
  const shown = shownField(field, context);
  if (shown?.type !== 'formula' && shown?.type !== 'rollup') return shown;
  const { format, result, timeZone } = shown.options;
  // The formula may have changed since, and a day has no format of a number.
  if (!format || !FORMATS[result]?.includes(format.type)) return shown;
  return { ...shown, type: format.type, options: format.type === 'dateTime' ? { ...format.options, timeZone } : format.options } as Field;
}

/** How a value behaves when it is compared, sorted or filtered. */
export type Behaviour = 'text' | 'number' | 'checkbox' | 'date' | 'dateTime' | 'option' | 'user' | 'link' | 'file' | 'list' | 'none';
const BEHAVIOUR: Record<Exclude<FieldType, 'formula' | 'rollup' | 'lookup'>, Behaviour> = {
  text: 'text', longText: 'text', url: 'text', email: 'text', phone: 'text',
  number: 'number', currency: 'number', percent: 'number', duration: 'number', rating: 'number', count: 'number', autonumber: 'number',
  checkbox: 'checkbox', date: 'date', dateTime: 'dateTime', createdTime: 'dateTime', modifiedTime: 'dateTime',
  singleSelect: 'option', multiSelect: 'option', singleUser: 'user', multiUser: 'user', createdBy: 'user', modifiedBy: 'user',
  link: 'link', attachment: 'file', button: 'none',
};
const BY_RESULT: Record<ResultType, Behaviour> = { text: 'text', number: 'number', checkbox: 'checkbox', date: 'date', dateTime: 'dateTime', list: 'list' };
/** For a lookup: how its items behave. */
export function behaviourOf(field: Field, context: Pick<CellContext, 'field'>): Behaviour {
  const shown = shownField(field, context);
  if (!shown || shown.type === 'lookup') return 'none';
  return shown.type === 'formula' || shown.type === 'rollup' ? BY_RESULT[shown.options.result] : BEHAVIOUR[shown.type];
}

/** Single values inside a cell: the items of a list or lookup, otherwise the value itself. Errors and blanks are left out. */
export function itemsOf(field: Field, cell: StoredCell): (string | number | boolean)[] {
  if (isEmptyCell(cell) || isCellError(cell)) return [];
  const parts: unknown[] = field.type === 'lookup' ? (cell as { value: unknown }[]).map((item) => item.value) : [cell];
  return parts.flat(5).filter((part): part is string | number | boolean => !isEmptyCell(part) && !isCellError(part));
}
