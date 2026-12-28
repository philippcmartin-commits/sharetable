import { newId } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { must } from '../pentest/studio.ts';
import { CLOSED, namesNothing, twoTables } from './two.ts';

it('is shown a base in which the other table doesn\'t exist', async () => {
  const world = await twoTables();
  const { base, ids, inProjects, inClients, lookup, rollup, token, boss, site } = world;
  await must(boss, 'POST', `${inProjects}/records/${ids.both}/comments`, { text: 'Hello' });
  await must(boss, 'PATCH', `${inProjects}/records`, { records: [{ id: ids.dark, fields: { [ids.client]: [ids.acme] } }] });
  const { ask } = await token(['read', 'create', 'change', 'delete', 'comments', 'files', 'structure']);

  const whole = await ask('GET', base);
  expect(whole.body.tables.map(({ id }: { id: string }) => id)).toEqual([ids.projects]);
  expect(whole.body.permissions).toEqual([]);
  expect(whole.body.tables[0].fields.find(({ id }: { id: string }) => id === ids.client)).toMatchObject({ access: 'readOnly', incomplete: true });
  const reads: [string, string, unknown?][] = [
    ['GET', base], ['GET', '/workspaces'], ['GET', `${base}/openapi.json`], ['GET', `${base}/people`], ['GET', `${base}/interfaces`], ['POST', `${inProjects}/records/query`, {}],
    ['POST', `${inProjects}/records/query`, { search: CLOSED }], ['POST', `${inProjects}/records/query`, { namesInAnswer: true }], ['GET', `${inProjects}/records/${ids.both}`],
    ['GET', `${inProjects}/records/${ids.dark}/history`], ['GET', `${inProjects}/records/${ids.both}/comments`],
  ];
  for (const [method, path, body] of reads) {
    const answer = await ask(method, path, body);
    expect(answer.status, `${path}: ${answer.text}`).toBe(200);
    namesNothing(answer, path, world);
  }
  const { records } = (await ask('POST', `${inProjects}/records/query`, {})).body;
  const both = records.find(({ id }: { id: string }) => id === ids.both);
  expect(both.fields[ids.client] ?? []).toEqual([]);
  expect(both.fields[lookup] ?? []).toEqual([]);
  expect(both.fields[rollup], 'worked out once for everybody').toBe(98_775);
  expect((await ask('POST', `${inProjects}/records/query`, { search: CLOSED })).body.records).toEqual([]);

  // Everything of the table itself, and of the base as a whole, is as if it weren't there.
  const nobodys = `${base}/tables/${newId('table')}`;
  for (const rest of ['/records/query', '/records', '/fields']) {
    const [closed, missing] = [await ask('POST', `${inClients}${rest}`, {}), await ask('POST', `${nobodys}${rest}`, {})];
    expect(closed.code, rest).toBe(missing.code);
    expect(closed.text.replaceAll(ids.clients, ''), rest).toBe(missing.text.replaceAll(nobodys.split('/').at(-1)!, ''));
  }
  for (const [method, path, body] of [
    ['GET', `${base}/syncs`], ['GET', `${base}/automations`], ['GET', `${base}/runs`], ['GET', `${base}/secrets`], ['GET', `${base}/extension-places`], ['GET', `${base}/ai-instructions`],
    ['POST', `${base}/tables`, { name: 'Mine', fields: [{ name: 'Name', type: 'text', options: {} }] }],
  ] as const) {
    const answer = await ask(method, path, body);
    expect(answer.status, `${method} ${path}: ${answer.text}`).toBeGreaterThanOrEqual(400);
    namesNothing(answer, path, world);
  }
  await site.stop();
}, 20_000);

it('can\'t ask about the other table through a filter, a sort, a match, a link, a formula or a new field, and learns nothing from the refusal', async () => {
  const world = await twoTables();
  const { ids, inProjects, lookup, back, token, site } = world;
  const { ask } = await token(['read', 'create', 'change', 'delete', 'comments', 'files', 'structure']);
  const by = (field: string, operator = 'isNotEmpty', value?: unknown) => ({ match: 'all', items: [{ field, operator, ...(value === undefined ? {} : { value }) }] });
  const missing = { field: newId('field'), record: newId('record'), table: newId('table') };
  const kept = JSON.stringify(site.db.prepare('SELECT * FROM links').all());
  /** Each with something closed, and with something in its place that has never been there. */
  const pairs: [string, string, (id: string) => object, string, string][] = [
    ['POST', '/records/query', (id) => ({ filter: by(id) }), ids.name, missing.field],
    ['POST', '/records/query', (id) => ({ filter: by(id) }), `${CLOSED} name`, 'Nothing here'],
    ['POST', '/records/query', (id) => ({ sort: [{ field: id, direction: 'asc' }] }), ids.value, missing.field],
    ['POST', '/records/query', (id) => ({ fields: [id] }), ids.name, missing.field],
    ['POST', '/records/query', (id) => ({ filter: by(ids.client, 'hasAnyOf', [id]) }), ids.acme, missing.record],
    ['PUT', '/records', (id) => ({ matchBy: [id], records: [{ fields: { [id]: 'x' } }] }), ids.name, missing.field],
    ['PATCH', '/records', (id) => ({ records: [{ id: ids.bright, fields: { [ids.client]: [id] } }] }), ids.shadow, missing.record],
    ['POST', '/records', (id) => ({ records: [{ fields: { [ids.title]: 'New', [ids.client]: [id] } }] }), ids.shadow, missing.record],
    ['PATCH', '/records', (id) => ({ records: [{ id, fields: { [ids.title]: 'x' } }] }), ids.acme, missing.record],
    ['POST', '/formula', (id) => ({ formula: `{${id}} & "x"` }), ids.name, missing.field],
    ['POST', '/fields', (tableId) => ({ name: 'New link', type: 'link', options: { tableId } }), ids.clients, missing.table],
    ['POST', '/fields', (id) => ({ name: 'New look', type: 'lookup', options: { linkFieldId: ids.client, targetFieldId: id, filter: null } }), ids.value, missing.field],
    ['POST', '/fields', (id) => ({ name: 'New sum', type: 'rollup', options: { linkFieldId: ids.client, targetFieldId: id, filter: null, formula: 'SUM(values)' } }), ids.value, missing.field],
    ['PATCH', `/fields/${lookup}`, (id) => ({ acceptLoss: true, field: { name: 'Client name', type: 'lookup', options: { linkFieldId: ids.client, targetFieldId: id, filter: null } } }), back, missing.field],
  ];
  for (const [method, path, body, closed, other] of pairs) {
    const [one, two] = [await ask(method, `${inProjects}${path}`, body(closed)), await ask(method, `${inProjects}${path}`, body(other))];
    const what = `${method} ${path} ${JSON.stringify(body(closed))}`;
    const said = (text: string, id: string): string => text.replaceAll(id, 'X').replace(/"readAt":[\d.]+/, '');
    expect(said(one.text, closed), what).toBe(said(two.text, other));
    if (path !== '/formula' && !JSON.stringify(body(closed)).includes('hasAnyOf')) expect(one.status, `${what}: ${one.text}`).toBeGreaterThanOrEqual(400);
    expect(one.text.replaceAll(closed, 'X'), what).not.toContain(CLOSED);
  }
  // The fields of the token's own table that show the other one don't answer questions about it either.
  for (const id of [lookup, ids.client]) {
    const found = async (operator: string, value?: unknown) => { const answer = await ask('POST', `${inProjects}/records/query`, { filter: by(id, operator, value) }); return answer.status === 200 ? answer.body.records.length : answer.code; };
    expect([0, 'invalidRequest', 'invalidValue', 'notFound'], id).toContain(await found('isNotEmpty'));
    if (id === lookup) expect([0, 'invalidRequest', 'invalidValue', 'notFound'], id).toContain(await found('contains', CLOSED));
  }
  expect(JSON.stringify(site.db.prepare('SELECT * FROM links').all()), 'the links are as they were').toBe(kept);
  await site.stop();
}, 20_000);

it('can\'t copy the other table out by changing or duplicating a field that shows it', async () => {
  const world = await twoTables();
  const { ids, inProjects, lookup, files, token, site } = world;
  const { ask } = await token(['read', 'create', 'change', 'delete', 'comments', 'structure']);
  const links = () => JSON.stringify(site.db.prepare('SELECT * FROM links').all());
  const before = links();
  for (const id of [ids.client, lookup, files]) {
    const said = [
      await ask('PATCH', `${inProjects}/fields/${id}`, { acceptLoss: true, field: { name: 'As text', type: 'text', options: {} } }),
      await ask('POST', `${inProjects}/fields/${id}/duplicate`, {}),
      await ask('POST', `${inProjects}/records/query`, {}), await ask('GET', world.base),
    ];
    for (const answer of said) namesNothing(answer, `${id}: ${answer.status}`, world);
  }
  expect(links()).toBe(before);
  await site.stop();
}, 20_000);

it('loses at once what the person loses, and gets nothing back that it doesn\'t hold', async () => {
  const { t, base, ids, inProjects, token, boss, send, site } = await twoTables();
  const { secret } = await send('owner', 'POST', '/me/tokens', { name: 'Theirs', canWrite: false, tables: [{ tableId: ids.projects, rights: ['read', 'change'] }] }).then(({ body }) => body);
  const { ask } = await token(['read']);
  const asked = async (method: string, path: string, body?: unknown) => (await fetch(`${site.as('boss').url}/api/v1${inProjects}${path}`, { method, headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: JSON.stringify(body) })).status;
  const read = () => asked('POST', '/records/query', {});
  const change = () => asked('PATCH', '/records', { records: [{ id: ids.bright, fields: { [ids.title]: 'Brighter' } }] });
  const role = (name: string) => must(boss, 'PUT', `${base}/access`, { principal: { type: 'user', id: t.people.owner }, scope: { level: 'table', id: ids.projects }, role: name });
  expect([await read(), await change()]).toEqual([200, 200]);
  await role('viewer');
  expect([await read(), await change()]).toEqual([200, 403]);
  await role('none');
  expect([await read(), await change()]).toEqual([404, 404]);
  await role('owner');
  expect([await read(), await change(), await asked('POST', '/records/delete', { ids: [ids.bright] })]).toEqual([200, 200, 403]);
  expect((await ask('POST', `${inProjects}/records`, { records: [{ fields: { [ids.title]: 'x' } }] })).code).toBe('notAllowed');
  await site.stop();
}, 20_000);
