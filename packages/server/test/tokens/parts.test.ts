import { expect, it } from 'vitest';
import { must } from '../pentest/studio.ts';
import { house } from '../syncs/house.ts';
import { twoTables } from './two.ts';
import type { Ask } from './two.ts';

const pdf = (): FormData => { const form = new FormData(); form.append('file', new Blob(['%PDF-1.4 x'], { type: 'application/pdf' }), 'plan.pdf'); return form; };

it('opens files only with that right, and adds them only where it may change records too', async () => {
  const { ids, inProjects, files, token, asker, boss, site } = await twoTables();
  const cell = `${inProjects}/records/${ids.bright}/fields/${files}/attachments`;
  const whole = asker((await must(boss, 'POST', '/me/tokens', { name: 'Whole', canWrite: true, baseIds: [site.t.base] })).secret);
  const { id } = (await whole('POST', cell, pdf())).body;
  await must(boss, 'PATCH', `${inProjects}/records`, { records: [{ id: ids.bright, fields: { [files]: [id] } }] });
  const open = (ask: Ask) => ask('GET', `${cell}/${id}`).then(({ status, code }) => code ?? status);
  const add = (ask: Ask) => ask('POST', cell, pdf()).then(({ status, code }) => code ?? status);
  const clear = (ask: Ask) => ask('PATCH', `${inProjects}/records`, { records: [{ id: ids.bright, fields: { [files]: [] } }] }).then(({ status, code }) => code ?? status);
  const [without, reads, both, adds] = [await token(['read', 'change']), await token(['read', 'files']), await token(['read', 'change', 'files']), await token(['create'])];
  expect([await open(without.ask), await add(without.ask), await clear(without.ask)]).toEqual(['notAllowed', 'notAllowed', 'notAllowed']);
  expect((await without.ask('GET', `${inProjects}/records/${ids.bright}`)).text, 'the name stays').toContain('plan.pdf');
  expect([await open(reads.ask), await add(reads.ask)]).toEqual([200, 'notAllowed']);
  expect([await open(adds.ask), await add(adds.ask)]).toEqual(['notFound', 'notFound']);
  expect([await open(both.ask), await add(both.ask), await clear(both.ask)]).toEqual([200, 200, 200]);
  await site.stop();
}, 20_000);

it('reads and writes comments only with that right', async () => {
  const { ids, inProjects, token, boss, site } = await twoTables();
  const words = `${inProjects}/records/${ids.bright}/comments`;
  const { id } = await must(boss, 'POST', words, { text: 'Quiet words' });
  const [without, one] = [await token(['read', 'create', 'change', 'delete', 'files', 'structure']), await token(['read', 'comments'])];
  for (const [method, path, body] of [['GET', words], ['POST', words, { text: 'Mine' }], ['GET', `${words}/${id}/versions`]] as const) {
    const answer = await without.ask(method, path, body);
    expect(answer.status, `${method} ${path}`).toBeGreaterThanOrEqual(400);
    expect(answer.text).not.toContain('Quiet words');
  }
  for (const path of ['', '/history']) expect((await without.ask('GET', `${inProjects}/records/${ids.bright}${path}`)).text).not.toContain('Quiet words');
  expect((await one.ask('GET', words)).text).toContain('Quiet words');
  expect((await one.ask('POST', words, { text: 'Mine' })).status).toBe(200);
  await site.stop();
}, 20_000);

it('learns of a copied table that it is one, but nothing of the other base, and gets no further than the sync', async () => {
  const h = await house();
  const copy = await h.sync([h.work.name, h.work.hours], { back: [h.work.name] });
  const own = await h.table(h.clients, 'Own', [{ name: 'Name', type: 'text', options: {} }]);
  const ask = async (body: object) => {
    const { secret } = await h.work.must('ada', 'POST', '/me/tokens', { name: 'One', canWrite: false, ...body });
    return async (method: string, path: string, sent?: unknown) => {
      const answer = await fetch(`${h.work.running.url}/api/v1${path}`, { method, headers: { authorization: `Bearer ${secret}`, ...(sent ? { 'content-type': 'application/json' } : {}) }, body: sent ? JSON.stringify(sent) : null });
      return { status: answer.status, text: await answer.text() };
    };
  };
  const rights = ['read', 'create', 'change', 'delete', 'structure'];
  const [copied, beside, source] = [await ask({ tables: [{ tableId: copy.tableId, rights }] }), await ask({ tables: [{ tableId: own.id, rights }] }), await ask({ tables: [{ tableId: h.work.tasks, rights: ['read'] }] })];
  const elsewhere = new RegExp(`${h.work.base}|${h.work.tasks}|${h.work.name}`);
  const inCopy = h.tableOf(h.clients, copy.tableId);
  const [row] = await h.rows(h.clients, copy.tableId).then((rows) => (rows.length > 0 ? rows : h.add(h.work.base, h.work.tasks, { [h.work.name]: 'Poster' }).then(async () => { await h.settled(); return h.rows(h.clients, copy.tableId); })));
  const described = await copied('GET', `/bases/${h.clients}`);
  expect(described.status).toBe(200);
  for (const answer of [described, await copied('POST', `${inCopy}/records/query`, {}), await copied('GET', `${inCopy}/records/${row?.id}/history`), await copied('GET', `/bases/${h.clients}/openapi.json`)]) expect(answer.text).not.toMatch(elsewhere);
  expect(JSON.parse(described.text).tables[0].sync).toMatchObject({ from: null });
  expect((await beside('GET', `/bases/${h.clients}`)).text).not.toMatch(new RegExp(`${copy.tableId}|"sync"`));
  // The table that is copied says nothing about where it goes.
  expect((await source('GET', `/bases/${h.work.base}`)).text).not.toMatch(new RegExp(`${h.clients}|${copy.tableId}`));
  for (const tokenAsk of [copied, beside]) for (const rest of ['', `/${copy.id}/log`]) expect((await tokenAsk('GET', `/bases/${h.clients}/syncs${rest}`)).status, rest).toBeGreaterThanOrEqual(400);
  const change = (fieldId: string, value: unknown) => copied('PATCH', `${inCopy}/records`, { records: [{ id: row?.id, fields: { [fieldId]: value } }] });
  expect([(await change(copy.of(h.work.name), 'Banner')).status, (await change(copy.of(h.work.hours), 3)).status]).toEqual([200, 403]);
  expect((await copied('POST', `${inCopy}/records`, { records: [{ fields: { [copy.of(h.work.name)]: 'New' } }] })).status).toBe(403);
  const adds = await ask({ tables: [{ tableId: copy.tableId, rights: ['create'] }] });
  expect((await adds('POST', `${inCopy}/records`, { records: [{ fields: {} }] })).status).toBeGreaterThanOrEqual(400);
  await h.work.running.stop();
}, 20_000);
