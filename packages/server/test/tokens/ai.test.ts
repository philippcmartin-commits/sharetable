import { expect, it } from 'vitest';
import type { TokenRight } from '@sharetable/shared';
import { TOOLS } from '../../src/mcp/tools/index.ts';
import { aiProgram, only } from '../mcp/client.ts';
import { must } from '../pentest/studio.ts';
import { CLOSED, twoTables } from './two.ts';
import type { Two } from './two.ts';

async function withAi() {
  const world = await twoTables();
  await must(world.boss, 'PATCH', '/ai/settings', { isOn: true, groups: only('read', 'records', 'structure', 'automations', 'publishing', 'scripts') });
  const program = async (rights: readonly TokenRight[]) => { const { id, secret } = await world.token(rights); return { id, ai: aiProgram(world.url, { authorization: `Bearer ${secret}` }) }; };
  return { ...world, program };
}
const place = ({ t, ids }: Two) => ({ base_id: t.base, table_id: ids.projects });
const names = async (ai: ReturnType<typeof aiProgram>): Promise<string[]> => (await ai.tools()).map(({ name }) => name);

it('is offered only the tools that its token can use somewhere', async () => {
  const { program, site } = await withAi();
  const [read, add, all] = [await names((await program(['read'])).ai), await names((await program(['create'])).ai), await names((await program(['read', 'create', 'change', 'delete', 'comments', 'files', 'structure'])).ai)];
  expect(read).toEqual(expect.arrayContaining(['describe_base', 'query_records', 'read_record']));
  for (const name of ['create_records', 'update_records', 'delete_records', 'add_comment', 'create_field', 'create_table', 'list_automations', 'list_pages']) expect(read, name).not.toContain(name);
  expect(add).toEqual(expect.arrayContaining(['describe_base', 'create_records']));
  for (const name of ['query_records', 'read_record', 'update_records', 'list_people']) expect(add, name).not.toContain(name);
  expect(all).toEqual(expect.arrayContaining(['create_records', 'update_records', 'delete_records', 'add_comment', 'create_field', 'create_view']));
  for (const name of ['create_table', 'create_automation', 'list_automations', 'publish_page']) expect(all, name).not.toContain(name);
  expect(all.every((name) => TOOLS.some((tool) => tool.name === name))).toBe(true);
  await site.stop();
}, 20_000);

it('reads no name, record or value of a table that is not chosen', async () => {
  const world = await withAi();
  const { program, ids, site, t, boss, inProjects } = world;
  await must(boss, 'POST', `${inProjects}/records/${ids.both}/comments`, { text: 'Hello' });
  const { ai } = await program(['read', 'create', 'change', 'delete', 'files', 'structure']);
  const here = place(world);
  for (const [name, args] of [
    ['list_bases', {}], ['describe_base', { base_id: t.base }], ['query_records', here], ['query_records', { ...here, search: CLOSED }], ['read_record', { ...here, record_id: ids.both }], ['read_record_history', { ...here, record_id: ids.both }], ['list_people', { base_id: t.base }],
  ] as const) {
    const reply = await ai.call(name, args);
    expect(reply.isError, `${name}: ${reply.text}`).toBe(false);
    for (const secret of [CLOSED, ids.acme, ids.shadow]) expect(reply.text, name).not.toContain(secret);
    if (name === 'read_record') expect(reply.text, 'comments are not in this token').not.toContain('Hello');
  }
  for (const [name, args] of [['describe_base', { base_id: t.base, table_ids: [ids.clients] }], ['query_records', { base_id: t.base, table_id: ids.clients }], ['create_table', { base_id: t.base, name: 'Mine', fields: [{ name: 'Name', type: 'text' }] }], ['list_automations', { base_id: t.base }]] as const) {
    const reply = await ai.call(name, args);
    if (name !== 'describe_base') expect(reply.isError, `${name}: ${reply.text}`).toBe(true);
    expect(reply.text, name).not.toContain(CLOSED);
  }
  await site.stop();
}, 20_000);

it('adds a record without being able to read, and its admin sees how far it reaches', async () => {
  const world = await withAi();
  const { program, site, boss, ids, t } = world;
  const { ai } = await program(['create']);
  const made = await ai.call('create_records', { ...place(world), records: [{ fields: { Title: 'From an AI' } }] });
  expect(made.isError, made.text).toBe(false);
  expect(made.data).toEqual({ ids: [expect.stringMatching(/^rec/)] });
  expect((await must(boss, 'GET', `${world.inProjects}/records/${made.data.ids[0]}`)).fields[ids.title]).toBe('From an AI');
  expect((await ai.call('query_records', place(world))).isError).toBe(true);
  const { connections } = await must(boss, 'GET', '/ai/connections');
  expect(connections).toHaveLength(1);
  expect(connections[0].reach).toMatchObject({ bases: [], canWrite: false, tables: [{ tableId: ids.projects, tableName: 'Projects', baseId: t.base, rights: ['create'] }] });
  // Whoever manages the settings but can't open the base sees that there is one, and not which.
  const others = await site.send('settingsOnly', 'GET', '/ai/connections');
  expect(others.status, others.text).toBe(200);
  expect(others.body.connections[0].reach.tables).toMatchObject([{ tableName: null, baseName: null }]);
  await site.stop();
}, 20_000);

it('with different rights in several places does through its tools only what it may in each', async () => {
  const world = await withAi();
  const { site, boss, ids, t, url } = world;
  const rights = ['read', 'create', 'change', 'delete', 'comments', 'files', 'structure'];
  const program = async (body: object) => aiProgram(url, { authorization: `Bearer ${(await must(boss, 'POST', '/me/tokens', { name: 'Mixed', canWrite: false, ...body })).secret}` });
  const inClients = { base_id: t.base, table_id: ids.clients };
  const record = { records: [{ fields: { [ids.name]: 'New' } }] };

  // Everything in one table, only adding in the one behind its links.
  const adds = await program({ tables: [{ tableId: ids.projects, rights }, { tableId: ids.clients, rights: ['create'] }] });
  expect((await adds.call('create_records', { ...inClients, ...record })).isError, 'control').toBe(false);
  for (const [name, args] of [['query_records', place(world)], ['query_records', { ...place(world), search: CLOSED }], ['read_record', { ...place(world), record_id: ids.both }], ['read_record_history', { ...place(world), record_id: ids.both }]] as const) {
    const { isError, text } = await adds.call(name, args);
    expect(isError, `${name}: ${text}`).toBe(false);
    for (const secret of [`${CLOSED} Acme`, `${CLOSED} Shadow`, ids.acme, ids.shadow]) expect(text, name).not.toContain(secret);
  }
  for (const [name, args] of [['query_records', inClients], ['read_record', { ...inClients, record_id: ids.acme }], ['update_records', { ...inClients, records: [{ id: ids.acme, fields: { [ids.name]: 'x' } }] }], ['delete_records', { ...inClients, record_ids: [ids.acme] }]] as const) {
    const { isError, text } = await adds.call(name, args);
    expect(isError, `${name}: ${text}`).toBe(true);
    expect(text).not.toContain(`${CLOSED} Acme`);
  }

  // A whole base only to read, and everything in a table of another one.
  const second = (await must(boss, 'POST', `/workspaces/${t.workspace}/bases`, { name: 'Second', timeZone: 'UTC' })).id;
  const mine = await must(boss, 'POST', `/bases/${second}/tables`, { name: 'Mine', fields: [{ name: 'Name', type: 'text', options: {} }] });
  const reads = await program({ baseIds: [t.base], tables: [{ tableId: mine.id, rights }] });
  expect((await reads.call('create_records', { base_id: second, table_id: mine.id, records: [{ fields: { Name: 'x' } }] })).isError, 'control').toBe(false);
  expect((await reads.call('query_records', inClients)).text, 'control').toContain(`${CLOSED} Acme`);
  const before = JSON.stringify(site.db.prepare('SELECT * FROM records WHERE table_id = ?').all(ids.clients));
  for (const [name, args] of [
    ['create_records', { ...inClients, ...record }], ['update_records', { ...inClients, records: [{ id: ids.acme, fields: { [ids.name]: 'x' } }] }], ['delete_records', { ...inClients, record_ids: [ids.acme] }],
    ['add_comment', { ...inClients, record_id: ids.acme, text: 'x' }], ['create_field', { ...inClients, name: 'x', type: 'text' }], ['create_table', { base_id: t.base, name: 'x', fields: [{ name: 'Name', type: 'text' }] }],
  ] as const) {
    const { isError, text } = await reads.call(name, args).catch((error: Error) => ({ isError: true, text: error.message }));
    expect(isError, `${name}: ${text}`).toBe(true);
    expect(text, 'refused for the right and not for the shape').toMatch(/permission|not allowed|may not|can only read|not known|unknown tool/i);
  }
  expect(JSON.stringify(site.db.prepare('SELECT * FROM records WHERE table_id = ?').all(ids.clients))).toBe(before);
  await site.stop();
}, 20_000);
