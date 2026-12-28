import type { FieldType, ReadCell, ScriptField } from '../../../../shared/src/index.ts';
import { asData, dateText } from '../json.ts';
import { isDate, isObject } from '../world/kinds.ts';
import { isComputed } from './fieldTypes.ts';

const isCellError = (cell: unknown): boolean => isObject(cell) && !Array.isArray(cell) && 'error' in cell;

/** What a script gets for an empty cell. Like the server when it reads one: a box is ticked or not, and nothing linked is 0. */
const EMPTY: Partial<Record<FieldType, ReadCell>> = { checkbox: false, count: 0 };

/** The value for the script, out of what the server sent. The result still belongs to our world and is copied on the way out. */
export function cellValue(field: ScriptField, cell: ReadCell | undefined): unknown {
  if (cell === undefined || cell === null) return EMPTY[field.type] ?? null;
  // Which record each value comes from is left out: scripts expect the plain values.
  if (field.type === 'lookup' && Array.isArray(cell)) return plainValues(cell as { value: unknown }[]);
  return cell;
}
function plainValues(items: readonly { value: unknown }[]): unknown[] {
  return items.flatMap(({ value }) => (Array.isArray(value) ? value.flat(20) as unknown[] : [value])).filter((value) => value !== null);
}

export function cellText(cell: ReadCell | undefined, text: string | undefined): string {
  if (isCellError(cell)) return '#ERROR!';
  if (text !== undefined) return text;
  // Left out by the server: the cell is empty or is its own text.
  if (cell === true) return 'checked';
  return typeof cell === 'string' || typeof cell === 'number' ? String(cell) : '';
}

/** A value of the script as the server takes it. undefined: leave the field as it is. */
export function cellToWrite(field: ScriptField, value: unknown): unknown {
  if (value === undefined) return undefined;
  const what = `The field "${field.name}"`;
  if (isComputed(field.type)) throw new Error(`${what} is filled by the server, a script can't write to it`);
  if (isDate(value)) {
    const text = dateText(value, what);
    return field.type === 'date' ? text.slice(0, text.indexOf('T')) : text;
  }
  return asData(value, what);
}
