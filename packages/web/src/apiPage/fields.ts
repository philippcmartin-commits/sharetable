import { READ_ONLY_TYPES } from '@toastable/shared';
import type { FieldDescription, FieldType } from '@toastable/shared';
import { FIELD_NAMES } from '../fields/fieldTypes.ts';

const USER = { id: 'usr0123456789abcd', name: 'Example' }; // no text
const RECORD = 'rec0123456789abcd';
const ATTACHMENT = { id: 'att0123456789abcd', filename: 'example.pdf', type: 'application/pdf', size: 13264, url: 'https://example.com/example.pdf' };
const AT = '2026-01-02T10:00:00.000Z';
const DAY = '2026-01-02';

/** An example would need the ID of something that exists, so they are left out. */
const NOT_IN_EXAMPLES: ReadonlySet<FieldType> = new Set(['link', 'attachment', 'singleUser', 'multiUser']);

/** One row of the table of fields on the page. */
interface FieldRow { name: string; id: string; label: string; isWritable: boolean; looksLike: string }
export function fieldRows(fields: readonly FieldDescription[]): FieldRow[] {
  return fields.map((field) => ({
    name: field.name, id: field.id, label: FIELD_NAMES[field.type],
    isWritable: field.access === 'editable' && !READ_ONLY_TYPES.has(field.type),
    looksLike: JSON.stringify(looksLike(field)),
  }));
}

/** Whether the create and update examples may write this field. */
export const writableInExamples = (field: FieldDescription): boolean =>
  field.access === 'editable' && !READ_ONLY_TYPES.has(field.type) && !NOT_IN_EXAMPLES.has(field.type)
  && !((field.type === 'singleSelect' || field.type === 'multiSelect') && field.options.options.length === 0);

/** One value as the API answers it. Options of a select come from the field itself. */
export function looksLike(field: FieldDescription): unknown {
  switch (field.type) {
    case 'text': case 'longText': case 'url': return 'Example'; // no text
    case 'email': return 'ada@example.com';
    case 'phone': return '+1 555 0100';
    case 'number': case 'currency': case 'duration': case 'rollup': return 0;
    case 'percent': return 0.5;
    case 'rating': case 'autonumber': return 1;
    case 'count': return 0;
    case 'checkbox': return true;
    case 'singleSelect': return field.options.options[0] ?? null;
    case 'multiSelect': return field.options.options.slice(0, 1);
    case 'date': return DAY;
    case 'dateTime': return AT;
    case 'createdTime': case 'modifiedTime': return field.options.withTime ? AT : DAY;
    case 'singleUser': case 'createdBy': case 'modifiedBy': return USER;
    case 'multiUser': return [USER];
    case 'attachment': return [ATTACHMENT];
    case 'link': return [{ id: RECORD, name: 'Example' }]; // no text
    case 'lookup': return [{ linkedRecordId: RECORD, value: 'Example' }]; // no text
    case 'formula': return { text: 'Example', number: 0, checkbox: true, date: DAY, dateTime: AT, list: ['Example'] }[field.options.result]; // no text
    case 'button': return field.options.address ? 'https://example.com' : null;
  }
}

/** One value as a request may send it. An option goes by its name, everything else as in an answer. */
export function writeValue(field: FieldDescription): unknown {
  if (field.type === 'singleSelect') return { name: field.options.options[0]?.name };
  if (field.type === 'multiSelect') return field.options.options.slice(0, 1).map(({ name }) => ({ name }));
  return ['number', 'currency', 'duration'].includes(field.type) ? 1 : looksLike(field);
}
