import { expect, it } from 'vitest';
import { PASSWORD } from '../accounts/world.ts';
import { browser } from '../app/client.ts';
import { must } from '../pentest/studio.ts';
import { CLOSED, namesNothing, twoTables } from './two.ts';

it('adds records and gets back only the ID and what it sent', async () => {
  const world = await twoTables();
  const { ids, inProjects, base, token, boss, site, url } = world;
  await must(boss, 'POST', `${inProjects}/fields`, { name: 'Twice', type: 'formula', options: { formula: `{${ids.title}} & {${ids.title}}` } });
  const state = (await must(boss, 'POST', `${inProjects}/fields`, { name: 'State', type: 'text', options: {}, defaultValue: 'Fresh' }).catch(() => null))?.id as string | undefined;
  const { ask, secret } = await token(['create']);
  const send = { records: [{ fields: { Title: 'From outside' } }, { fields: { [ids.title]: 'Another' } }] };
  const made = await ask('POST', `${inProjects}/records`, send);
  expect(made.status, made.text).toBe(200);
  expect(Object.keys(made.body).sort()).toEqual(['added', 'readAt', 'records']);
  expect(made.body.records).toEqual([]);
  expect(made.body.added.map(({ fields }: { fields: object }) => fields)).toEqual(send.records.map(({ fields }) => fields));
  for (const one of made.body.added) expect(Object.keys(one).sort()).toEqual(['fields', 'id']);
  const stored = await must(boss, 'GET', `${inProjects}/records/${made.body.added[0].id}`);
  expect(stored.fields[ids.title]).toBe('From outside');
  if (state) expect(stored.fields[state]).toBeDefined();

  // The same request again: the answer from the first time, and no second record.
  const again = async (): Promise<any> => (await fetch(`${url}/api/v1${inProjects}/records`, { method: 'POST', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json', 'idempotency-key': 'once' }, body: JSON.stringify(send) })).json();
  const [first, second] = [await again(), await again()];
  expect(second.added).toEqual(first.added);
  expect(first.added[0].id).not.toBe(made.body.added[0].id);

  const [own] = made.body.added as { id: string }[];
  for (const [method, path, body] of [
    ['POST', '/records/query', {}], ['GET', `/records/${own?.id}`], ['GET', `/records/${own?.id}/history`], ['GET', `/records/${own?.id}/comments`], ['PATCH', '/records', { records: [{ id: own?.id, fields: { Title: 'x' } }] }],
    ['PUT', '/records', { matchBy: ['Title'], records: [{ fields: { Title: 'From outside' } }] }], ['POST', '/records/delete', { ids: [own?.id] }], ['POST', '/formula', { formula: '1' }], ['POST', '/fields', { name: 'F', type: 'text', options: {} }],
  ] as const) {
    const answer = await ask(method, `${inProjects}${path}`, body);
    expect(answer.status, `${method} ${path}: ${answer.text}`).toBeGreaterThanOrEqual(400);
    expect(answer.text).not.toMatch(/From outside|Bright|Dark/);
  }

  // It is told which fields it can fill, and nothing about the records or the other table.
  const [described, api] = [await ask('GET', base), await ask('GET', `${base}/openapi.json`)];
  for (const answer of [described, api]) { expect(answer.status, answer.text).toBe(200); namesNothing(answer, 'the description', world); expect(answer.text).not.toMatch(/Twice|Worth|Client name/); }
  expect(described.body.tables[0]).toMatchObject({ id: ids.projects, permissions: ['record.create'], views: [] });
  expect(Object.values(api.body.paths).flatMap((path) => Object.keys(path as object))).toEqual(['post']);
  await site.stop();
}, 20_000);

it('learns nothing from what is refused: links, closed fields, and a record that its owner may not have', async () => {
  const { t, ids, inProjects, base, token, boss, site, rollup, url } = await twoTables();
  const { ask } = await token(['create']);
  const count = () => site.db.prepare('SELECT count(*) AS n FROM records WHERE table_id = ?').get(ids.projects)?.['n'];
  const before = count();
  for (const fields of [{ [ids.client]: [ids.acme] }, { Client: [] }, { [rollup]: 5 }, { 'Not there': 'x' }]) {
    const answer = await ask('POST', `${inProjects}/records`, { records: [{ fields }] });
    expect(answer.status, answer.text).toBeGreaterThanOrEqual(400);
    expect(answer.text).not.toContain(CLOSED);
  }
  // Its owner may only have records with a certain title.
  await must(boss, 'PUT', `${base}/record-rules`, { principal: { type: 'user', id: t.people.editor }, tableId: ids.projects, records: { match: 'all', items: [{ fieldId: ids.title, operator: 'is', value: 'Mine' }] } });
  await must(boss, 'PUT', `${base}/permissions`, { principal: { type: 'user', id: t.people.editor }, scope: { level: 'base', id: t.base }, permission: 'token.create' });
  // A new right signs out, so they sign in again.
  const editor = browser(url);
  await must(editor, 'POST', '/session', { email: 'editor@example.com', password: PASSWORD });
  const { secret } = await must(editor, 'POST', '/me/tokens', { name: 'Theirs', canWrite: false, tables: [{ tableId: ids.projects, rights: ['create'] }] });
  const add = async (title: string) => fetch(`${url}/api/v1${inProjects}/records`, { method: 'POST', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: JSON.stringify({ records: [{ fields: { Title: title } }] }) });
  expect((await add('Yours')).status).toBeGreaterThanOrEqual(400);
  expect(count()).toBe(before);
  expect((await add('Mine')).status).toBe(200);
  expect(count()).toBe(Number(before) + 1);
  await site.stop();
}, 20_000);
