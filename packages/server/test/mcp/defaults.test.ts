import { expect, it } from 'vitest';
import { studioWithAi } from './client.ts';

/** An AI names options by their names, also in default values. */
it('sets default values, sees them, and takes them away', async () => {
  const { ai, running } = await studioWithAi();
  const call = async (name: string, args: object = {}) => {
    const reply = await ai.call(name, args);
    if (reply.isError) throw new Error(`${name}: ${reply.text}`);
    return reply;
  };
  const base_id = (await call('list_bases')).data[0].bases[0].id as string;
  const { id: table_id, fieldIds } = (await call('create_table', { base_id, name: 'Jobs', fields: [
    { name: 'Name', type: 'text' }, { name: 'Status', type: 'singleSelect', options: { options: ['Open', 'Done'] }, default: { is: 'value', value: 'Open' } }, { name: 'Due', type: 'date', default: { is: 'now' } },
  ] })).data;
  const tags = (await call('create_field', { base_id, table_id, name: 'Tags', type: 'multiSelect', options: { options: ['Red', 'Blue'] }, default: { is: 'value', value: ['Blue'] } })).data.id;
  const made = async () => {
    const [record_id] = (await call('create_records', { base_id, table_id, records: [{ fields: { Name: 'New' } }] })).data.ids;
    return (await call('read_record', { base_id, table_id, record_id })).data.fields;
  };
  expect(await made()).toMatchObject({ Name: 'New', Status: 'Open', Tags: ['Blue'], Due: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
  const status = fieldIds[1];
  await call('update_field', { base_id, table_id, field_id: status, default: { is: 'value', value: 'Done' } });
  await call('update_field', { base_id, table_id, field_id: tags, default: null });
  const fields = (await call('describe_base', { base_id, table_ids: [table_id] })).data.tables[0].fields as { name: string; default?: unknown }[];
  expect(fields.map(({ name, default: begins }) => [name, begins])).toEqual([['Name', undefined], ['Status', { is: 'value', value: expect.stringMatching(/^sel/) }], ['Due', { is: 'now' }], ['Tags', undefined]]);
  // A button opens an address, keeps it with another label, and gives it up for what takes its place.
  const button = async (options: object) => {
    await call('update_field', { base_id, table_id, field_id: open, options });
    return (await call('describe_base', { base_id, table_ids: [table_id] })).data.tables[0].fields.find(({ id }: { id: string }) => id === open).options;
  };
  const open = (await call('create_field', { base_id, table_id, name: 'Look', type: 'button', options: { address: { formula: '"https://example.com/" & {Name}' } } })).data.id;
  expect(await button({ label: 'Map' })).toMatchObject({ label: 'Map', address: { formula: '"https://example.com/" & {Name}' } });
  expect((await ai.call('update_field', { base_id, table_id, field_id: open, options: { automationId: 'autAAAAAAAAAAAAAA' } })).text).not.toContain('either starts');
  const after = await made();
  expect([after.Status, after.Tags ?? null]).toEqual(['Done', null]);
  expect((await ai.call('update_field', { base_id, table_id, field_id: status, default: { is: 'value', value: 'Nowhere' } })).isError).toBe(true);
  await running.stop();
}, 20_000);
