import { AppError, isId, phrase } from '@sharetable/shared';
import type { Field, FieldType, Id, Said } from '@sharetable/shared';
import { asValue } from '../../language/said.ts';
import { convertToCell } from '../cells/convert.ts';
import { instantFrom } from '../cells/validate.ts';
import type { Reach } from './reach.ts';
import { kindOf } from './shapes.ts';
import type { Shape } from './shapes.ts';

type Kind = NonNullable<ReturnType<typeof kindOf>>['kind'];
const UNFIT: Record<Kind, (name: string) => Said> = {
  text: (name) => phrase('A text does not fit into “{name}”', { name }), number: (name) => phrase('A number does not fit into “{name}”', { name }), checkbox: (name) => phrase('Yes or no does not fit into “{name}”', { name }),
  user: (name) => phrase('A person does not fit into “{name}”', { name }), option: (name) => phrase('An option does not fit into “{name}”', { name }), file: (name) => phrase('A file does not fit into “{name}”', { name }),
  date: (name) => phrase('A date does not fit into “{name}”', { name }), record: (name) => phrase('A record does not fit into “{name}”', { name }), recordId: (name) => phrase('A record does not fit into “{name}”', { name }),
  other: (name) => phrase('A whole object does not fit into “{name}”', { name }),
};
const NO_RECORD: Record<Kind, string> = {
  text: phrase('This step needs a record, not a text'), number: phrase('This step needs a record, not a number'), checkbox: phrase('This step needs a record, not yes or no'), user: phrase('This step needs a record, not a person'),
  option: phrase('This step needs a record, not an option'), file: phrase('This step needs a record, not a file'), date: phrase('This step needs a record, not a date'),
  record: phrase('Choose which record'), recordId: phrase('Choose which record'), other: phrase('This step needs a record, not a whole object'),
};
const PLAIN: readonly Kind[] = ['text', 'number', 'checkbox', 'user', 'option', 'file', 'date', 'recordId'];
/**
 * What can end up in a field of this type, at least sometimes: a text can turn out to be a number or a date, and an option can have the name of
 * a person. Everything else fails each time. `running/given.ts` and `cells/convert.ts` say so, and a change there may need one here.
 */
const TAKES: Partial<Record<FieldType, readonly Kind[]>> = {
  text: PLAIN, longText: PLAIN, url: PLAIN, email: PLAIN, phone: PLAIN, singleSelect: PLAIN, multiSelect: PLAIN,
  number: ['text', 'number'], currency: ['text', 'number'], percent: ['text', 'number'], duration: ['text', 'number'], rating: ['text', 'number'],
  checkbox: ['text', 'number', 'checkbox'], date: ['text', 'date'], dateTime: ['text', 'date'],
  singleUser: ['text', 'user'], multiUser: ['text', 'user'], link: ['text', 'date', 'record', 'recordId'], attachment: ['file'],
};
/** A linked record brings its name along, a whole record doesn't. */
const isNamed = (shape: Shape): boolean => (shape.is === 'list' ? isNamed(shape.of) : shape.is === 'cell');

/** Why this value can never be written into the field, or null. */
export function misfit(field: Field, shape: Shape, reach: Reach, timeZone: string): Said | null {
  if (shape.is === 'fixed') return fixedMisfit(field, shape.value, timeZone);
  const given = kindOf(shape, reach);
  const takes = TAKES[field.type];
  if (!given || !takes) return null;
  const { kind, tableId } = given;
  if (field.type === 'link' && tableId && tableId !== field.options.tableId) return phrase('“{name}” links to another table than the one this record is in', { name: field.name });
  if (takes.includes(kind) || (kind === 'record' && isNamed(shape) && takes === PLAIN)) return null;
  return kind === 'record' && takes === PLAIN ? phrase('A whole record does not fit into “{name}”. Choose one of its fields', { name: field.name }) : UNFIT[kind](field.name);
}

/** Names of people and records are looked up when the step runs, so here any of them could be right. */
const ANYBODY = { user: () => 'usr00000000000000' as Id<'user'>, record: () => 'rec00000000000000' as Id<'record'> };
function fixedMisfit(field: Field, value: unknown, timeZone: string): Said | null {
  if (field.type === 'attachment') return value === null || value === '' ? null : phrase('A file can only come from another field with files');
  // The step takes the day of it.
  if (field.type === 'date' && instantFrom(value) !== null) return null;
  try {
    const converted = convertToCell(field, value, { field: () => undefined, linkName: () => '', user: () => undefined, file: () => undefined, timeZone }, ANYBODY);
    return 'newOptions' in converted ? phrase('“{name}” has no option “{option}”', { name: field.name, option: (converted.newOptions[0] ?? '').slice(0, 100) }) : null;
  } catch (error) {
    if (error instanceof AppError) return phrase('“{name}”: {problem}', { name: field.name, problem: asValue(error.said) });
    throw error;
  }
}

/** Why this value can never say which record of the table is meant, or null. */
export function noRecordOf(tableId: Id<'table'>, shape: Shape, reach: Reach): Said | null {
  if (shape.is === 'fixed') {
    const { value } = shape;
    const id = Array.isArray(value) && value.length === 1 ? value[0] : value;
    return typeof id === 'string' && isId('record', id.trim()) ? null : phrase('Choose which record');
  }
  const given = kindOf(shape, reach);
  if (!given || given.kind === 'text') return null;
  if (given.tableId === undefined) return NO_RECORD[given.kind];
  return given.tableId === tableId ? null : phrase('This record is in another table than the step works on');
}
