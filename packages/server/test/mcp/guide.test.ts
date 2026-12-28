import { afterAll, beforeAll, expect, it } from 'vitest';
import { FIELD_TYPES } from '@sharetable/shared';
import * as examples from '../../src/mcp/guide/examples.ts';
import { GUIDE_TOPICS, guideText } from '../../src/mcp/guide/index.ts';
import { USUAL_OPTIONS } from '../../src/mcp/tools/fieldOptions.ts';
import { studioWithAi } from './client.ts';

/** Every example of the guide is sent, with real IDs in the place of the made-up ones. */
let studio: Awaited<ReturnType<typeof studioWithAi>>;
let ids: Record<string, string>;
let place: { base_id: string; table_id: string };
const real = <T>(example: T): T => JSON.parse(Object.entries(ids).reduce((text, [name, id]) => text.replaceAll(new RegExp(`(?<=")${name}(?=")`, 'g'), id), JSON.stringify(example))) as T;
async function works(name: string, args: object, why = name) {
  const reply = await studio.ai.call(name, args);
  expect(reply.isError, `${why}: ${reply.text}`).toBe(false);
  return reply;
}
beforeAll(async () => {
  studio = await studioWithAi({ isOn: true, groups: { scripts: true } });
  const base_id = studio.baseId;
  const user = (await works('list_people', { base_id })).data.users[0].id;
  const clients = (await works('create_table', { base_id, name: 'Clients', fields: [{ name: 'Name', type: 'text' }, { name: 'City', type: 'text' }] })).data;
  const fields = [
    { name: 'Name', type: 'text' }, { name: 'Status', type: 'singleSelect', options: { options: ['Open', 'Done'] } }, { name: 'Tags', type: 'multiSelect', options: { options: ['Film', 'Sound'] } },
    { name: 'Hours', type: 'number', options: { precision: 1 } }, { name: 'Budget', type: 'currency' }, { name: 'Share', type: 'percent' }, { name: 'Length', type: 'duration' }, { name: 'Stars', type: 'rating' },
    { name: 'Done', type: 'checkbox' }, { name: 'Due', type: 'date' }, { name: 'Start', type: 'dateTime' }, { name: 'Site', type: 'url' }, { name: 'Client', type: 'link', options: { tableId: clients.id } }, { name: 'Owner', type: 'singleUser' },
  ];
  const { id: table_id, fieldIds } = (await works('create_table', { base_id, name: 'Jobs', fields })).data;
  place = { base_id, table_id };
  const client = (await works('create_records', { base_id, table_id: clients.id, records: [{ fields: { Name: 'Harbour' } }] })).data.ids[0];
  const field = (name: string): string => fieldIds[fields.findIndex((one) => one.name === name)];
  ids = { tblA: table_id, tblB: clients.id, fldA: field('Name'), fldStatus: field('Status'), fldNumber: field('Hours'), fldDate: field('Due'), fldLink: field('Client'), fldB: clients.fieldIds[1], recA: client, usrA: user };
});
afterAll(async () => { await studio.running.stop(); });

it('has examples of values that can be written as they stand there', async () => {
  const [id] = (await works('create_records', { ...place, records: [{ fields: real(examples.CELLS) }] })).data.ids;
  const { fields } = (await works('read_record', { ...place, record_id: id })).data;
  expect(fields).toMatchObject({ Name: 'Harbour film', Status: 'Open', Tags: ['Film', 'Sound'], Hours: 7.5, Share: 0.25, Length: 5400, Done: true, Due: '2026-03-31', Client: [{ id: ids['recA'], name: 'Harbour' }] });
  await works('create_records', { ...place, records: [{ fields: { Share: '25%', Length: '1:30' } }] });
});
it('has examples of filters that find something or nothing, but work', async () => {
  for (const [name, filter] of Object.entries(examples.FILTERS)) await works('query_records', { ...place, filter }, name);
  expect((await works('query_records', { ...place, filter: examples.FILTERS['Open and more than 5 hours'] })).data.records).toHaveLength(1);
});
it('has examples of fields', async () => {
  for (const { name, ...field } of real(examples.FIELDS)) await works('create_field', { ...place, ...field, name: `${name} example` }, name);
});
it('has examples of views, forms and pages', async () => {
  for (const [name, config] of Object.entries(real(examples.VIEWS))) await works('create_view', { ...place, name, config }, name);
  await works('create_form', { ...place, name: 'Form', form: real(examples.FORM) });
  const { id: interface_id } = (await works('create_interface', { base_id: place.base_id, name: 'Portal' })).data;
  for (const [name, example] of Object.entries(examples.PAGES)) {
    // The last one lists the page before it.
    const { data } = await works('create_page', { base_id: place.base_id, interface_id, name, draft: real(example) }, name);
    expect(data.problems, name).toBeUndefined();
    ids['pagA'] = data.id;
  }
});
it('has examples of automations that could be published', async () => {
  const drafts = { ...real(examples.AUTOMATIONS), script: { trigger: { type: 'recordCreated', tableId: place.table_id }, steps: [examples.SCRIPT_STEP] } };
  for (const [name, draft] of Object.entries(drafts)) {
    const isScript = name === 'script';
    const reply = await studio.ai.call('create_automation', { base_id: place.base_id, name: name.slice(0, 50), draft });
    // This token was not made for scripts.
    expect({ name, isError: reply.isError, problems: reply.data?.problems }, reply.text).toEqual({ name, isError: isScript, problems: undefined });
  }
});
it('has texts for every topic, with all types of fields', async () => {
  for (const topic of GUIDE_TOPICS) {
    const { text } = await works('read_guide', { topic });
    expect(text, topic).toBe(guideText(topic));
    expect(text.length, topic).toBeGreaterThan(500);
    expect(text.length, topic).toBeLessThan(40_000);
  }
  for (const type of FIELD_TYPES) expect(guideText('fields')).toContain(type);
  expect(Object.keys(USUAL_OPTIONS).filter((type) => !FIELD_TYPES.includes(type as never))).toEqual([]);
});
