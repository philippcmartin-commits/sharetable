import { AppError, isId } from '@sharetable/shared';
import type { FieldDescription, SelectOption } from '@sharetable/shared';
import type { Ask } from '../ask.ts';
import { isObject } from '../messages.ts';
import type { Arguments } from '../tool.ts';
import { at } from './shapes.ts';

/**
 * Conditions and forms know an option by its ID, and one with a name in its place is not wrong: it only never fits. An AI would believe the empty answer.
 * So names become IDs here, in everything with an operator and in what a form fills in, and a name that nobody knows is refused.
 */
export async function withOptionIds<T>(ask: Ask<'readBase'>, args: Arguments, value: T): Promise<T> {
  if (!mayNameOptions(value)) return value;
  const { tables } = await ask('readBase', { params: at(args) });
  const byId = new Map(tables.flatMap(({ fields }) => fields.map((field) => [field.id as string, field])));
  const here = tables.find(({ id }) => id === args['table_id'])?.fields ?? [];
  return replaced(value, (key) => byId.get(key) ?? here.find(({ name }) => name === key), byId) as T;
}
const mayNameOptions = (value: unknown): boolean => (Array.isArray(value) ? value.some(mayNameOptions) : isObject(value) && ('operator' in value || 'defaultValue' in value || Object.values(value).some(mayNameOptions)));

type Find = (key: string) => FieldDescription | undefined;
function replaced(value: unknown, find: Find, byId: ReadonlyMap<string, FieldDescription>, path: (string | number)[] = []): unknown {
  if (Array.isArray(value)) return value.map((one, index) => replaced(one, find, byId, [...path, index]));
  if (!isObject(value)) return value;
  const { operator, fieldId, field: named = fieldId } = value;
  const options = typeof named === 'string' ? optionsOf(find(named), byId) : null;
  const holder = typeof operator === 'string' && operator !== 'contains' && operator !== 'doesNotContain' ? 'value' : 'defaultValue';
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, options && key === holder ? idsIn(one, options, [...path, key]) : replaced(one, find, byId, [...path, key])]));
}
function idsIn(value: unknown, options: readonly SelectOption[], path: (string | number)[]): unknown {
  if (Array.isArray(value)) return value.map((one, index) => idsIn(one, options, [...path, index]));
  if (typeof value !== 'string' || isId('option', value)) return value;
  const option = options.find(({ name }) => name === value) ?? options.find(({ name }) => name.toLowerCase() === value.toLowerCase());
  if (!option) throw new AppError('invalidValue', 'This field has no option with this name. describe_base has all of them', { path });
  return option.id;
}
/** null: no select, also not through a lookup. */
function optionsOf(field: FieldDescription | undefined, byId: ReadonlyMap<string, FieldDescription>): readonly SelectOption[] | null {
  const shown = field?.type === 'lookup' ? field.shows ?? byId.get(field.options.targetFieldId) : field;
  return shown?.type === 'singleSelect' || shown?.type === 'multiSelect' ? shown.options.options : null;
}
