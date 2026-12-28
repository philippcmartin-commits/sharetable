import { expect, it } from 'vitest';
import { newId, pathParams, routeList } from '@sharetable/shared';
import { MARK, newSite } from './cast.ts';
import type { Site } from './cast.ts';

const inTables = routeList.filter(({ path }) => path.includes(':tableId'));
/** What is left of an answer without the number of the request. */
const plain = (text: string): string => text.replace(/"requestId":"[^"]*"/, '');

it.each(['editor', 'owner'] as const)('a table that is closed to the %s of the base answers like one that never existed, on every route', async (actor) => {
  const site = await newSite();
  const { t, db, send } = site;
  db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, 'user', ?, 'table', ?, 'none', 't')").run(newId('grant'), t.people[actor], t.table);
  const real: Record<string, string> = { baseId: t.base, tableId: t.table, recordId: t.record, fieldId: t.filesField, attachmentId: t.attachment, commentId: t.comment, viewId: t.view, exportId: newId('export'), runId: t.run };
  const invented = { ...real, tableId: newId('table'), recordId: newId('record'), fieldId: newId('field'), attachmentId: newId('attachment'), commentId: newId('comment'), viewId: newId('view'), runId: newId('run') };
  const ask = (route: (typeof inTables)[number], ids: Record<string, string>) =>
    send(actor, route.method, pathParams(route.path).reduce<string>((path, name) => path.replace(`:${name}`, ids[name] ?? ''), route.path).replace('/api/v1', ''), route.method === 'GET' ? undefined : {});
  expect(inTables.length).toBeGreaterThan(20);
  for (const route of inTables) {
    const [closed, missing] = [await ask(route, real), await ask(route, invented)];
    expect([route.name, closed.status, closed.code]).toEqual([route.name, 404, 'notFound']);
    expect(plain(closed.text)).toBe(plain(missing.text));
  }
  expect((await send(actor, 'GET', `/bases/${t.base}`)).text).not.toContain(`${MARK} Projects`);
});

it('SQL in names, cells, filters, sorts, search and formulas stays text', async () => {
  const { t, send, db }: Site = await newSite();
  const must = async (method: string, path: string, body: unknown) => { const reply = await send('owner', method, path, body); expect([path, reply.status, reply.text]).toEqual([path, 200, reply.text]); return reply.body; };
  const count = () => ['users', 'records', 'fields', 'tables'].map((name) => Number(db.prepare(`SELECT count(*) AS n FROM ${name}`).get()?.['n']));
  const users = count()[0];
  for (const [at, attack] of ["'; DROP TABLE users; --", '" OR 1=1 --', "') UNION SELECT password_hash FROM users --", "x' || (SELECT password_hash FROM users) || '", '%_\\'].entries()) {
    const table = await must('POST', `/bases/${t.base}/tables`, { name: `${at} ${attack}`, fields: [{ name: attack, type: 'text', options: {} }] });
    const base = `/bases/${t.base}/tables/${table.id}`;
    const described = (await must('GET', `/bases/${t.base}`, undefined)).tables.find((one: { id: string }) => one.id === table.id);
    expect(described.name).toBe(`${at} ${attack}`);
    const [field] = described.fields;
    expect(field.name).toBe(attack);
    const text = `"${attack.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
    const formula = await must('POST', `${base}/fields`, { name: 'Formula', type: 'formula', options: { formula: `CONCATENATE({${field.id}}, ${text})` } });
    const made = await must('POST', `${base}/records`, { records: [{ fields: { [field.id]: attack } }, { fields: { [field.id]: 'other' } }] });
    expect(made.records.map((record: { fields: Record<string, unknown> }) => record.fields[formula.id])).toEqual([attack + attack, `other${attack}`]);
    const found = async (body: object) => (await must('POST', `${base}/records/query`, body)).records.map((record: { fields: Record<string, unknown> }) => record.fields[field.id]);
    for (const operator of ['is', 'contains']) expect(await found({ filter: { match: 'all', items: [{ field: field.id, operator, value: attack }] } })).toEqual([attack]);
    expect(await found({ search: attack })).toEqual([attack, 'other']);
    expect(await found({ sort: [{ field: attack, direction: 'asc' }] })).toHaveLength(2);
    expect((await must('PUT', `${base}/records`, { matchBy: [attack], records: [{ fields: { [attack]: attack } }] })).created).toEqual([]);
    expect((await send('owner', 'POST', `${base}/records/query`, { sort: [{ field: `${attack}x`, direction: 'asc' }] })).code).toBe('notFound');
  }
  expect(count()[0]).toBe(users);
  // Not even an ID in the path reaches the database as it is.
  for (const id of ["' OR 1=1 --", `${t.table}' --`]) expect((await send('owner', 'POST', `/bases/${t.base}/tables/${encodeURIComponent(id)}/records/query`, {})).code).toBe('notFound');
});
