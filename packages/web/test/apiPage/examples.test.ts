import { describe, expect, it } from 'vitest';
import type { FieldDescription, Id, TableDescription } from '@sharetable/shared';
import { codeFor, examplesFor } from '../../src/apiPage/examples.ts';
import type { May } from '../../src/apiPage/examples.ts';

const TID = 'tbl0123456789abcd' as Id<'table'>;
const BASE = 'app0123456789abcd';
const MAY: May = { read: true, create: true, update: true, delete: true };
const field = (id: string, name: string, more: Partial<FieldDescription> = {}): FieldDescription =>
  ({ id: id as Id<'field'>, tableId: TID, name, description: '', type: 'text', options: {}, access: 'editable', ...more }) as FieldDescription;
const table = (fields: FieldDescription[]): TableDescription =>
  ({ id: TID, name: 'Projects', description: '', permissions: ['record.read', 'record.create', 'record.update', 'record.delete'], primaryFieldId: fields[0]?.id ?? null, fields, views: [] });
const example = (fields: FieldDescription[], title: string, may: May = MAY) => {
  const found = examplesFor(BASE, table(fields), may).find((one) => one.title === title);
  expect(found, `no example named ${title}`).toBeDefined();
  return found!;
};
const code = (fields: FieldDescription[], title: string, language: 'curl' | 'javascript' | 'python') => codeFor(example(fields, title), language, 'https://table.example');
const URL_OF_RECORDS = `https://table.example/api/v1/bases/${BASE}/tables/${TID}/records`;
const options = [{ id: 'sel11111111111111' as Id<'option'>, name: 'Open', color: 'red' as const }, { id: 'sel22222222222222' as Id<'option'>, name: 'Done', color: 'green' as const }];

describe('the examples', () => {
  it('use the first option of a select, and a filter that fits the first field', () => {
    const fields = [field('fld11111111111111', 'Name'), field('fld22222222222222', 'State', { type: 'singleSelect', options: { options } })];
    expect(example(fields, 'Create records').body).toEqual({ records: [{ fields: { Name: 'Example', State: { name: 'Open' } } }] });
    expect(example(fields, 'List records with a filter').body).toEqual({ filter: { match: 'all', items: [{ field: 'Name', operator: 'contains', value: 'Example' }] } });
    expect(example(fields, 'Update a record, or create it if there is none').body).toMatchObject({ matchBy: ['Name'] });
  });
  it('leave out what needs something that exists: people, links, files, a select without options', () => {
    const fields = [field('fld11111111111111', 'Day', { type: 'date', options: { format: 'iso' } }), field('fld22222222222222', 'Lead', { type: 'singleUser' }), field('fld33333333333333', 'State', { type: 'singleSelect', options: { options: [] } })];
    expect(example(fields, 'Create records').body).toEqual({ records: [{ fields: { Day: '2026-01-02' } }] });
  });
  it('work when no field takes text, and when there are no fields at all', () => {
    expect(example([field('fld11111111111111', 'Done', { type: 'checkbox' })], 'List records with a filter').body)
      .toEqual({ filter: { match: 'all', items: [{ field: 'Done', operator: 'is', value: true }] } });
    expect(example([], 'List records with a filter')).toMatchObject({ body: {}, isPossible: true });
  });
  it('say so when no field can be written', () => {
    const formula = field('fld11111111111111', 'Answer', { type: 'formula', options: { formula: '1 + 1', result: 'number', timeZone: 'UTC' }, access: 'readOnly' });
    for (const title of ['Create records', 'Update records']) expect(example([formula], title)).toMatchObject({ isPossible: false, note: 'This table has no field that an example could fill.' });
  });
  it('show a note instead of code for what the role does not allow', () => {
    const readOnly: May = { read: true, create: false, update: false, delete: false };
    const all = examplesFor(BASE, table([field('fld11111111111111', 'Name')]), readOnly);
    expect(all.filter((one) => one.isPossible).map((one) => one.title)).toEqual(['List records with a filter', 'Read one record']);
    for (const one of all.filter((item) => !item.isPossible)) expect(one.note).toBe('Your role does not allow this in this table.');
  });
});

describe('the code of an example', () => {
  /** A name with everything that could end a text too early. The flow "api" runs the JavaScript against a server. */
  const NASTY = "O'Brien \"hard\" \\ $\nnext";
  const fields = [field('fld11111111111111', NASTY)];
  const body = { records: [{ fields: { [NASTY]: 'Example' } }] };
  it('curl: the body is one word of the shell', () => {
    const [head, word = ''] = code(fields, 'Create records', 'curl').split('--data ');
    expect(head).toBe(`curl '${URL_OF_RECORDS}' \\\n  -X POST \\\n  -H 'Authorization: Bearer YOUR_TOKEN' \\\n  -H 'Content-Type: application/json' \\\n  `);
    expect(JSON.parse(word.slice(1, -1).replaceAll("'\\''", "'"))).toEqual(body);
  });
  it('JavaScript: what it sends is the body', async () => {
    const sent: unknown[] = [];
    const run = new Function('fetch', `return (async () => { ${code(fields, 'Create records', 'javascript')} return data; })()`) as (send: unknown) => Promise<unknown>;
    await run((url: string, init: { body: string }) => { sent.push(url, JSON.parse(init.body)); return Promise.resolve({ json: () => Promise.resolve({}) }); });
    expect(sent).toEqual([URL_OF_RECORDS, body]);
  });
  it('Python: names keep their escapes', () => {
    expect(code(fields, 'Create records', 'python')).toContain('                "O\'Brien \\"hard\\" \\\\ $\\nnext": "Example",\n');
  });
  it('a request without a body sends none', () => {
    expect(code(fields, 'Read one record', 'curl')).toBe(`curl '${URL_OF_RECORDS}/rec0123456789abcd' \\\n  -H 'Authorization: Bearer YOUR_TOKEN'`);
    expect(code(fields, 'Read one record', 'javascript')).not.toContain('body');
    expect(code(fields, 'Read one record', 'python')).not.toContain('json.dumps');
  });
});
