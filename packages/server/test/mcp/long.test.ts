import { expect, it } from 'vitest';
import { ANSWER_MOST } from '../../src/mcp/saying.ts';
import { toolCalled } from '../../src/mcp/tools/index.ts';
import { studioWithAi } from './client.ts';

const MOST = ANSWER_MOST + 1000;

it('gives long lists in pages that fit, without a gap and without anything twice', async () => {
  const { ai, running, baseId: base_id } = await studioWithAi();
  const { id: table_id } = (await ai.call('create_table', { base_id, name: 'Jobs', fields: [{ name: 'Name', type: 'text' }, { name: 'Notes', type: 'longText' }] })).data;
  const names = Array.from({ length: 100 }, (_, index) => `Job ${String(index).padStart(3, '0')}`);
  for (const part of [names.slice(0, 50), names.slice(50)]) await ai.call('create_records', { base_id, table_id, records: part.map((Name) => ({ fields: { Name, Notes: `${'"long" '.repeat(300)}end` } })) });

  const seen: string[] = [];
  let cursor: string | undefined;
  let pages = 0;
  do {
    const { said, data, text } = await ai.call('query_records', { base_id, table_id, limit: 100, sort: [{ field: 'Name', direction: 'asc' }], ...(cursor ? { cursor } : {}) });
    expect(text.length).toBeLessThan(MOST);
    expect(said.includes('there are more')).toBe(data.cursor !== undefined);
    expect(data.records[0].fields.Notes).toMatch(/… \[cut, 2103 characters in all\]$/);
    seen.push(...data.records.map(({ fields }: { fields: { Name: string } }) => fields.Name));
    cursor = data.cursor as string | undefined;
    pages += 1;
  } while (cursor && pages < 20);
  expect(seen).toEqual(names);
  expect(pages).toBeGreaterThan(1);

  const { data: { records: [first] } } = await ai.call('query_records', { base_id, table_id, limit: 1 });
  expect((await ai.call('read_record', { base_id, table_id, record_id: first.id })).data.fields.Notes, 'whole in read_record').toHaveLength(2103);
  await running.stop();
}, 20_000);

it('gives a single long thing in parts that can be put together again', async () => {
  const { ai, running, baseId: base_id } = await studioWithAi();
  const { id: table_id } = (await ai.call('create_table', { base_id, name: 'Jobs', fields: [{ name: 'Name', type: 'text' }, { name: 'Notes', type: 'longText' }] })).data;
  const Notes = Array.from({ length: 9000 }, (_, index) => `line "${index}"\n`).join('').slice(0, 95_000).trim();
  const { data: { ids: [record_id] } } = await ai.call('create_records', { base_id, table_id, records: [{ fields: { Name: 'Long', Notes } }] });
  const parts: string[] = [];
  // As an AI does it: with the text that the answer names.
  const nextOf = (next: string): string | undefined => /"part": "([^"]+)"/.exec(next)?.[1];
  let part: string | undefined;
  do {
    const { data, text } = await ai.call('read_record', { base_id, table_id, record_id, ...(part ? { part } : {}) });
    expect(text.length).toBeLessThan(MOST);
    parts.push(data.json);
    part = nextOf(data.next);
  } while (part && parts.length < 10);
  expect(parts.length).toBeGreaterThan(2);
  expect(JSON.parse(parts.join('')).fields.Notes).toBe(Notes);

  // Parts of two states never look as if they belonged together, also when it is short meanwhile.
  const second = nextOf((await ai.call('read_record', { base_id, table_id, record_id })).data.next);
  for (const text of [`${Notes.slice(0, 60_000)} other`, 'short']) {
    await ai.call('update_records', { base_id, table_id, records: [{ id: record_id, fields: { Notes: text } }] });
    expect((await ai.call('read_record', { base_id, table_id, record_id, part: second })).text).toContain('call again without "part"');
  }
  for (const wrong of ['2', '2-abc', 'x']) expect((await ai.call('read_record', { base_id, table_id, record_id, part: wrong })).text, wrong).toContain('(conflict)');
  await running.stop();
});

it('says less about each table when a base is large, and everything about those one asks for', async () => {
  const table = (index: number, fields: number) => ({
    id: `tbl${String(index).padStart(14, '0')}`, name: `Table ${index}`, description: 'What it is for', permissions: ['record.read'], primaryFieldId: 'fldA', views: [{ id: 'viwA', name: 'All', personal: false, locked: false, revision: '1', state: 'complete', config: { type: 'grid' } }],
    fields: Array.from({ length: fields }, (_, field) => ({ id: `fld${index}x${field}`, name: `Field ${field}`, description: '', type: 'singleSelect', access: 'editable', revision: '1', options: { options: Array.from({ length: 30 }, (_name, option) => ({ id: `sel${option}`, name: `A long name ${option}`, color: 'red' })) } })),
  });
  const describe = async (tables: number, fields: number, table_ids?: string[]) => {
    const base = { id: 'appA', name: 'Work', timeZone: 'UTC', permissions: ['record.read'], tables: Array.from({ length: tables }, (_, index) => table(index, fields)) };
    const ask = async (route: string): Promise<unknown> => (route === 'readBase' ? base : { text: '' });
    return await toolCalled('describe_base')?.run(ask as never, { base_id: 'appA', ...(table_ids ? { table_ids } : {}) }) as { note: string; data: any };
  };
  const small = await describe(2, 3);
  expect(small.note).toBe('');
  expect(small.data.tables[1].fields[0].options.options).toHaveLength(30);
  const large = await describe(10, 5);
  expect(JSON.stringify(large).length).toBeLessThan(MOST);
  expect(large.note).toContain('options and descriptions of fields are left out');
  expect(large.data.tables[0].fields[1]).toEqual({ id: 'fld0x1', name: 'Field 1', type: 'singleSelect' });
  const huge = await describe(20, 200);
  expect(JSON.stringify(huge).length).toBeLessThan(MOST);
  expect(huge.data.tables[0]).toEqual({ id: table(0, 0).id, name: 'Table 0', fields: 200, views: 1 });
  expect((await describe(20, 200, [table(3, 0).id])).data.tables[0].fields[7].options.options).toHaveLength(30);
  expect((await describe(1, 1, ['tblAAAAAAAAAAAAAA'])).note).toContain('Not all of these tables exist');
});
