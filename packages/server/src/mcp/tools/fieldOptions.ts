import { newId } from '@toastable/shared';
import type { FieldDescription, SelectOption } from '@toastable/shared';
import { isObject } from '../messages.ts';

const COLORS = ['blue', 'teal', 'green', 'yellow', 'orange', 'red', 'pink', 'purple', 'brown', 'gray'];
/** Taken for whatever was not sent. The guide "fields" has the same table. */
export const USUAL_OPTIONS: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  number: { precision: 0 }, currency: { precision: 2, symbol: '€' }, percent: { precision: 0 }, duration: { format: 'h:mm' }, rating: { max: 5 },
  singleSelect: { options: [] }, multiSelect: { options: [] }, date: { format: 'local' }, dateTime: { format: 'local', hour12: false, timeZone: null },
  createdTime: { withTime: true }, modifiedTime: { withTime: true, watchedFieldIds: null }, modifiedBy: { watchedFieldIds: null }, button: { label: 'Open', color: 'blue', automationId: null },
};

/** Settings of a field as an AI writes them: options of a select may be only names. Those that are there already keep their ID, so records keep their values. */
export function filledOptions(type: unknown, options: unknown, before?: FieldDescription): unknown {
  const all: Record<string, unknown> = { ...(typeof type === 'string' && Object.hasOwn(USUAL_OPTIONS, type) ? USUAL_OPTIONS[type] : {}), ...(before && before.type === type ? sendable(before) : {}), ...(isObject(options) ? options : {}) };
  if (options !== undefined && !isObject(options)) return options;
  if (type === 'button' && isObject(options)) return oneAction(all, options);
  if (type !== 'singleSelect' && type !== 'multiSelect') return all;
  if (!Array.isArray(all['options'])) return all;
  const known: readonly SelectOption[] = before?.type === 'singleSelect' || before?.type === 'multiSelect' ? before.options.options : [];
  return { ...all, options: all['options'].map((one: unknown, index) => optionFrom(one, index, known)) };
}
/** A button does one thing: what was sent takes the place of the other. */
function oneAction(all: Record<string, unknown>, { automationId, address }: Record<string, unknown>): object {
  if (address) return automationId === undefined ? { ...all, automationId: null } : all;
  if (!automationId && address === undefined) return all;
  const { address: _, ...rest } = all;
  return rest;
}
/** The settings that are there, without what only the server works out. */
function sendable(field: FieldDescription): object {
  if (field.type === 'link') { const { tableId, single, reverseFieldId } = field.options; return { tableId, single, withReverse: reverseFieldId !== null }; }
  if (field.type !== 'formula' && field.type !== 'rollup') return field.options;
  const { result: _, ...rest } = field.options;
  return rest;
}
function optionFrom(sent: unknown, index: number, known: readonly SelectOption[]): unknown {
  const option = typeof sent === 'string' ? { name: sent } : sent;
  if (!isObject(option)) return sent;
  const before = known.find(({ id, name }) => (option['id'] === undefined ? name === option['name'] : id === option['id']));
  return { id: before?.id ?? newId('option'), color: before?.color ?? COLORS[index % COLORS.length], ...option };
}

/** A field of a new table or a new field. What is not an object goes on as it is, and the route says what is wrong. */
export function filledField(field: unknown): unknown {
  if (!isObject(field)) return field;
  const options = filledOptions(field['type'], field['options']);
  return { ...field, options, ...(field['default'] === undefined ? {} : { default: filledDefault(field['default'], options) }) };
}
/** Options in a default value may be names. One that nobody knows goes on as it is, and the route refuses it. */
export function filledDefault(wanted: unknown, options: unknown): unknown {
  const known = isObject(options) && Array.isArray(options['options']) ? options['options'].filter(isObject) : [];
  if (!isObject(wanted) || known.length === 0) return wanted;
  const idOf = (one: unknown): unknown => known.find(({ name }) => name === one)?.['id'] ?? one;
  return { ...wanted, value: Array.isArray(wanted['value']) ? wanted['value'].map(idOf) : idOf(wanted['value']) };
}
