import { operatorsFor, t } from '@sharetable/shared';
import type { TableDescription } from '@sharetable/shared';
import { jsonText, pythonLiteral, shellSingle } from './escape.ts';
import { looksLike, writableInExamples, writeValue } from './fields.ts';

export type Language = 'curl' | 'javascript' | 'python';
export const LANGUAGES: readonly (readonly [Language, string])[] = [['curl', 'curl'], ['javascript', 'JavaScript'], ['python', 'Python']]; // no text
/** One shown request. */
interface Example {
  title: string; method: string; path: string; /** null: nothing is sent along. */ body: Record<string, unknown> | null;
  /** Without the right or the fields for it there is only the note and no code. */ isPossible: boolean; note: string | null;
}
export interface May { read: boolean; create: boolean; update: boolean; delete: boolean }
const RECORD = 'rec0123456789abcd';

/** One condition that fits the first field it can: a text to search in, a number or a check, else "not empty". */
function conditionFor(table: TableDescription): { field: string; operator: string; value?: unknown } | null {
  const fields = table.fields;
  if (fields.length === 0) return null;
  const text = fields.find((field) => operatorsFor(field).includes('contains'));
  if (text) return { field: text.name, operator: 'contains', value: 'Example' }; // no text
  const numeric = fields.find((field) => operatorsFor(field).includes('is') && ['number', 'currency', 'percent', 'duration', 'rating', 'count', 'autonumber'].includes(field.type));
  if (numeric) return { field: numeric.name, operator: 'is', value: looksLike(numeric) };
  const check = fields.find((field) => field.type === 'checkbox');
  if (check) return { field: check.name, operator: 'is', value: true };
  const first = fields[0];
  return first ? { field: first.name, operator: 'isNotEmpty' } : null;
}

/** The requests the page shows. They work as they are, apart from the token and the ID of a record. */
export function examplesFor(baseId: string, table: TableDescription, may: May, refusal = t('Your role does not allow this in this table.')): Example[] {
  const at = `/api/v1/bases/${baseId}/tables/${table.id}/records`;
  const writable = table.fields.filter(writableInExamples);
  const fields = Object.fromEntries(writable.map((field) => [field.name, writeValue(field)]));
  const condition = conditionFor(table);
  const key = writable.find((field) => field.type === 'text' || field.type === 'email' || field.type === 'number');
  const example = (title: string, method: string, path: string, isAllowed: boolean, body: Example['body'], more: { isPossible?: boolean; note?: string } = {}): Example => ({
    title, method, path, body, isPossible: isAllowed && more.isPossible !== false,
    note: isAllowed ? more.note ?? null : refusal,
  });
  const withId = t('Put the ID of a record, for example from the list above, in place of {id}.', { id: RECORD });
  const nothingToWrite = { isPossible: false, note: t('This table has no field that an example could fill.') };
  return [
    example(t('List records with a filter'), 'POST', `${at}/query`, may.read, condition ? { filter: { match: 'all', items: [condition] } } : {},
      { note: t('With more records than fit in one answer, "cursor" is filled. Send it along to get the next page.') }),
    example(t('Read one record'), 'GET', `${at}/${RECORD}`, may.read, null, { note: withId }),
    example(t('Create records'), 'POST', at, may.create, { records: [{ fields }] },
      writable.length === 0 ? nothingToWrite : {
        note: may.read ? t('Up to 50 at once. Either all are created or none. A field that you leave out gets its default value; null leaves it empty.')
          : t('Up to 50 at once. Either all are created or none. The answer has only the IDs and what was sent, in "added", because this token does not read.'),
      }),
    example(t('Update records'), 'PATCH', at, may.update, { records: [{ id: RECORD, fields }] }, writable.length > 0 ? { note: `${t('Only the fields that you send are changed.')} ${withId}` } : nothingToWrite),
    ...(key ? [example(t('Update a record, or create it if there is none'), 'PUT', at, may.create && may.update, { matchBy: [key.name], records: [{ fields }] },
      { note: t('Looks for the record by its {field}. Good for data that comes from another program again and again.', { field: key.name }) })] : []),
    example(t('Delete records'), 'POST', `${at}/delete`, may.delete, { ids: [RECORD] }, { note: `${t('They go to the trash, where they can be restored.')} ${withId}` }),
  ];
}

/** The example as code of one language, with `YOUR_TOKEN` and the address it runs against. */
export function codeFor({ method, path, body }: Example, language: Language, origin: string): string {
  const url = `${origin}${path}`;
  if (language === 'curl') return curl(url, method, body);
  return language === 'javascript' ? javascript(url, method, body) : python(url, method, body);
}
type Body = Example['body'];

const curl = (url: string, method: string, body: Body): string => [
  `curl ${shellSingle(url)}`, ...(method === 'GET' ? [] : [`  -X ${method}`]), "  -H 'Authorization: Bearer YOUR_TOKEN'", // no text
  ...(body ? ["  -H 'Content-Type: application/json'", `  --data ${shellSingle(jsonText(body, 2))}`] : []),
].join(' \\\n');

const javascript = (url: string, method: string, body: Body): string => [
  `const answer = await fetch(${jsonText(url)}, {`, // no text
  ...(method === 'GET' ? [] : [`  method: '${method}',`]),
  `  headers: { Authorization: 'Bearer YOUR_TOKEN'${body ? ", 'Content-Type': 'application/json'" : ''} },`,
  ...(body ? [`  body: JSON.stringify(${indented(jsonText(body, 2), 2)}),`] : []),
  '});', 'const data = await answer.json();',
].join('\n');

const python = (url: string, method: string, body: Body): string => [
  'import json', 'from urllib.request import Request, urlopen', '',
  ...(body ? [`body = ${pythonLiteral(body, 4)}`] : []), // no text
  `request = Request(${pythonLiteral(url)}, method='${method}', headers={`, // no text
  "    'Authorization': 'Bearer YOUR_TOKEN',",
  ...(body ? ["    'Content-Type': 'application/json',", "}, data=json.dumps(body).encode('utf-8'))"] : ['})']),
  'with urlopen(request) as answer:', '    data = json.load(answer)',
].join('\n');

/** All lines but the first moved in, to stand inside of something. */
const indented = (text: string, spaces: number): string => text.replaceAll('\n', `\n${' '.repeat(spaces)}`);
