import { beforeAll, expect, it } from 'vitest';
import { source, when } from '../pages/studio.ts';
import { workshop } from '../extensions/workshop.ts';
import type { Workshop } from '../extensions/workshop.ts';
import { PASSWORD } from '../accounts/world.ts';

/** An extension is code of ours that goes to strangers, so a link has it only where somebody said so. */
let w: Workshop;
let page: string;
let roof: string;
beforeAll(async () => {
  w = await workshop();
  w.db.prepare("INSERT INTO settings (key, value) VALUES ('viewLinks', 'true')").run();
  await w.must('ada', 'POST', '/session/confirm', { password: PASSWORD });
  roof = await w.add(w.tasks, { [w.name]: 'Roof', [w.notes]: 'Unseen' });
  await w.add(w.tasks, { [w.name]: 'Door' });
  const wants = { key: 'tasks', source: source(w.tasks, [{ fieldId: w.name, editable: true }], { filter: when(w.name, 'is', 'Roof'), allowCreate: true, allowDelete: true }), fields: { title: [w.name] } };
  page = await w.page(w.extensionPage(await w.extension(undefined, 'Board', 'export default () => "for everybody";'), [wants]));
}, 60_000);
const links = () => `${w.inPortal}/view-links`;
const post = async (path: string, body: object) => {
  const answer = await fetch(`${w.running.url}/api/v1/view/${path}`, { method: 'POST', headers: { origin: w.running.url, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: answer.status, text: await answer.text() };
};

it('shows none unless the link says so, and then its code, its records and nothing to change', async () => {
  expect((await w.send('ada', 'POST', links(), { name: 'x', expiresAt: null, pages: [{ pageId: page, version: 'none' }] })).body.error).toMatchObject({ code: 'invalidValue', path: ['pages', 0] });
  const pages = [{ pageId: page, extension: true }];
  const { extensions, versions } = await w.must('ada', 'POST', `${links()}/preview`, { pages });
  expect(extensions).toEqual([{ page: 'Page', name: 'Board' }]);
  const { id, secret } = await w.must('ada', 'POST', links(), { name: 'x', expiresAt: null, pages: [{ ...pages[0], ...versions[0] }] });
  const seen = await post('page', { secret, pageId: page });
  const { parts, config } = JSON.parse(seen.text);
  expect(parts[0].table).toMatchObject({ permissions: ['record.read'], fields: [{ id: w.name, access: 'readOnly' }] });
  expect(config.sources[0].source).toMatchObject({ allowCreate: false, allowDelete: false, allowComments: false, filter: null, fields: [{ fieldId: w.name, editable: false }] });
  expect((await post('code', { secret, pageId: page })).text).toContain('for everybody');
  const records = await post('records', { secret, pageId: page, item: 0, tableId: w.tasks, asked: {} });
  expect(JSON.parse(records.text).records.map((record: { id: string }) => record.id)).toEqual([roof]);
  for (const { text } of [seen, records]) for (const word of ['Unseen', 'ada', 'Ada', w.base, w.portal]) expect(text).not.toContain(word);
  // Taken out of the link by hand, it is closed on every way.
  w.db.prepare('UPDATE view_link_pages SET extension = 0 WHERE link_id = ?').run(id);
  for (const [path, more] of [['open', {}], ['page', { pageId: page }], ['code', { pageId: page }], ['records', { pageId: page, item: 0, tableId: w.tasks, asked: {} }]] as const) expect([path, (await post(path, { secret, ...more })).status]).toEqual([path, 404]);
});
it('stays for looking only, also with a link that may change something', async () => {
  w.db.prepare("INSERT INTO settings (key, value) VALUES ('viewLinksMayChange', 'true')").run();
  const pages = [{ pageId: page, extension: true }];
  const rights = { mayChange: true, mayDelete: true };
  const { versions, tables } = await w.must('ada', 'POST', `${links()}/preview`, { pages, ...rights });
  expect(tables[0].changes).toEqual({ fields: [], create: false, delete: false });
  const { secret } = await w.must('ada', 'POST', links(), { name: 'x', expiresAt: null, pages: [{ ...pages[0], ...versions[0] }], ...rights });
  const at = { secret, pageId: page, item: 0, tableId: w.tasks };
  const { parts } = JSON.parse((await post('page', { secret, pageId: page })).text);
  expect(parts[0].table).toMatchObject({ permissions: ['record.read'], fields: [{ id: w.name, access: 'readOnly' }] });
  const { version = 'x' } = JSON.parse((await post('record', { ...at, recordId: roof })).text);
  const tries = [['change', { ...at, recordId: roof, version, fields: { [w.name]: 'By a stranger' } }], ['create', { ...at, fields: { [w.name]: 'Roof' } }], ['delete', { ...at, recordId: roof }]] as const;
  for (const [path, body] of tries) expect([path, (await post(path, body)).status]).toEqual([path, 403]);
  expect((await w.must('ada', 'GET', `/bases/${w.base}/tables/${w.tasks}/records/${roof}`)).fields[w.name]).toBe('Roof');
});
