import { newId } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { must } from '../pentest/studio.ts';
import { CLOSED, twoTables } from './two.ts';

const ALL = ['read', 'create', 'change', 'delete', 'comments', 'files', 'structure'];
const pdf = (): FormData => { const form = new FormData(); form.append('file', new Blob(['%PDF-1.4 x'], { type: 'application/pdf' }), 'plan.pdf'); return form; };

it('every right in one table and only adding in the table behind its links shows nothing of the records there', async () => {
  const { boss, ids, inProjects, inClients, base, site, asker, lookup, rollup, back } = await twoTables();
  await must(boss, 'PATCH', `${inProjects}/records`, { records: [{ id: ids.dark, fields: { [ids.client]: [ids.acme] } }] });
  const asked = async (clients: string[]) => {
    const { secret } = await must(boss, 'POST', '/me/tokens', { name: 'Mixed', canWrite: false, tables: [{ tableId: ids.projects, rights: ALL }, { tableId: ids.clients, rights: clients }] });
    return asker(secret);
  };
  const [adds, reads] = [await asked(['create']), await asked(['read', 'create'])];
  const by = (field: string, operator: string, value?: unknown) => ({ filter: { match: 'all', items: [{ field, operator, ...(value === undefined ? {} : { value }) }] } });
  const query = `${inProjects}/records/query`;
  const questions: [string, string, object?][] = [
    ['POST', query, {}], ['POST', query, by(ids.client, 'isNotEmpty')], ['POST', query, by(ids.client, 'hasAnyOf', [ids.acme])], ['POST', query, by(lookup, 'contains', CLOSED)], ['POST', query, { search: 'Shadow' }],
    ['GET', `${inProjects}/records/${ids.dark}/history`], ['POST', `${inClients}/records/query`, {}], ['GET', `${inClients}/records/${ids.acme}`],
  ];
  const names = async (ask: typeof adds) => Promise.all(questions.map(async ([method, path, body]) => {
    const { text } = await ask(method, path, body);
    return [`${CLOSED} Acme`, `${CLOSED} Shadow`, ids.acme, ids.shadow].some((one) => text.includes(one));
  }));
  expect((await names(reads)).filter(Boolean).length, 'control: with reading it is all there').toBeGreaterThanOrEqual(6);
  expect(await names(adds)).toEqual(questions.map(() => false));
  for (const operator of ['isNotEmpty', 'contains'] as const) for (const field of [ids.client, lookup]) expect((await adds('POST', query, by(field, operator, operator === 'contains' ? 'Shadow' : undefined))).body.records).toEqual([]);
  // Nor by building.
  for (const [type, options] of [['formula', { formula: '{Client}&""' }], ['formula', { formula: 'IF({Client name}, 1, 0)' }], ['count', { linkFieldId: ids.client, filter: null }],
    ['rollup', { linkFieldId: ids.client, targetFieldId: ids.value, filter: null, formula: 'MAX(values)' }], ['link', { tableId: ids.clients }]] as const) {
    expect((await adds('POST', `${inProjects}/fields`, { name: `New ${type}`, type, options })).status, type).toBeGreaterThanOrEqual(400);
  }
  const only = { match: 'all', items: [{ fieldId: ids.status, operator: 'is', value: 'closed' }] };
  expect((await adds('PATCH', `${inProjects}/fields/${rollup}`, { acceptLoss: true, field: { type: 'rollup', options: { linkFieldId: ids.client, targetFieldId: ids.value, filter: only, formula: 'SUM(values)' } } })).status).toBe(403);
  // A new client that links back to a project: the project still doesn't show it.
  expect((await adds('POST', `${inClients}/records`, { records: [{ fields: { [ids.name]: `${CLOSED} new`, [back]: [ids.bright] } }] })).status).toBe(200);
  expect((await adds('POST', query, {})).text).not.toContain(CLOSED);
  expect((await adds('GET', `${base}/trash`)).status).toBe(403);
  await site.stop();
}, 20_000);

it('writing in one table opens no way to write in a whole base that it only reads', async () => {
  const { boss, ids, inProjects, base, site, asker, files, t } = await twoTables();
  const second = (await must(boss, 'POST', `/workspaces/${t.workspace}/bases`, { name: 'Second', timeZone: 'UTC' })).id;
  const mine = (await must(boss, 'POST', `/bases/${second}/tables`, { name: 'Mine', fields: [{ name: 'Name', type: 'text', options: {} }] })).id;
  const ask = asker((await must(boss, 'POST', '/me/tokens', { name: 'Two', canWrite: false, baseIds: [t.base], tables: [{ tableId: mine, rights: ALL }] })).secret);
  expect((await ask('POST', `/bases/${second}/tables/${mine}/records`, { records: [{ fields: { Name: 'x' } }] })).status, 'control').toBe(200);
  expect((await ask('GET', `${inProjects}/records/${ids.bright}`)).status, 'control').toBe(200);
  const grid = { type: 'grid', filter: null, sort: [], fields: [], color: null, group: [], rowHeight: 'short' };
  const field = { name: 'x', type: 'text', options: {} };
  for (const [method, path, body] of [
    ['POST', `${inProjects}/records`, { records: [{ fields: { Title: 'x' } }] }], ['PATCH', `${inProjects}/records`, { records: [{ id: ids.bright, fields: { Title: 'x' } }] }],
    ['PUT', `${inProjects}/records`, { matchBy: ['Title'], records: [{ fields: { Title: 'Bright' } }] }],
    ['POST', `${inProjects}/records/delete`, { ids: [ids.bright] }], ['POST', `${inProjects}/records/${ids.bright}/comments`, { text: 'x' }], ['POST', `${inProjects}/records/${ids.bright}/fields/${files}/attachments`, pdf()],
    ['PATCH', inProjects, { name: 'x' }], ['POST', `${inProjects}/fields`, field], ['PATCH', `${inProjects}/fields/${ids.title}`, { field: { name: 'x' } }], ['POST', `${inProjects}/fields/${ids.title}/duplicate`, {}],
    ['POST', `${inProjects}/views`, { name: 'x', config: grid }], ['POST', `${inProjects}/views`, { name: 'x', config: grid, personal: true }], ['POST', `${base}/tables`, { name: 'N', fields: [field] }],
    ['PATCH', `${base}/automations/${t.automation}`, { name: 'x' }], ['POST', `${base}/automations/${t.automation}/publish`, {}], ['POST', `${base}/automations/${t.automation}/test`, {}],
  ] as [string, string, unknown][]) expect((await ask(method, path, body)).code, `${method} ${path}`).toBe('notAllowed');
  await site.stop();
}, 20_000);

it('the trash, a cursor and a repeated request follow what the token holds now', async () => {
  const { boss, ids, inProjects, inClients, base, site, token, url } = await twoTables();
  await must(boss, 'POST', `${inClients}/records/delete`, { ids: [ids.shadow] });
  await must(boss, 'POST', `${inProjects}/records/delete`, { ids: [ids.both] });
  const [all, noDelete] = [await token(ALL as never), await token(['read', 'change'])];
  const back = (ask: typeof all.ask, id: string) => ask('POST', `${base}/trash/restore`, { ids: [id] });
  expect((await back(all.ask, ids.shadow)).text).toBe((await back(all.ask, newId('record'))).text);
  expect((await back(noDelete.ask, ids.both)).status).toBe(403);
  expect((await back(all.ask, ids.both)).status, 'control').toBe(200);

  const { cursor } = (await all.ask('POST', `${inProjects}/records/query`, { limit: 1 })).body;
  const once = async () => {
    const headers = { authorization: `Bearer ${all.secret}`, 'content-type': 'application/json', 'idempotency-key': 'k' };
    const answer = await fetch(`${url}/api/v1${inProjects}/records`, { method: 'POST', headers, body: JSON.stringify({ records: [{ fields: { Title: 'Once' } }] }) });
    return answer.json() as Promise<any>;
  };
  expect((await once()).records[0]).toHaveProperty('number');
  await must(boss, 'PATCH', `/me/tokens/${all.id}`, { tables: [{ tableId: ids.projects, rights: ['create'] }] });
  expect((await all.ask('POST', `${inProjects}/records/query`, { cursor })).status).toBe(404);
  expect((await once())).toMatchObject({ records: [], added: [{ fields: { Title: 'Once' } }] });
  await site.stop();
}, 20_000);
