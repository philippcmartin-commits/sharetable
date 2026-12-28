import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { filesWith, TASKS, workshop } from '../extensions/workshop.ts';
import type { Workshop } from '../extensions/workshop.ts';
import { list, source, when } from '../pages/studio.ts';

/**
 * Two clients in one base, and a page with an extension that a fixed filter holds to one of them. Code that a stranger's browser runs has the secret of its page in reach,
 * so what it could ask for itself is tried here. What it can ask the app for is `packages/web/test/extensions/filesByLink.test.ts`.
 */
let w: Workshop;
let files: Id<'field'>;
let hidden: Id<'field'>;
let page: string;
let second: string;
let unlinked: string;
let own: Record<'record' | 'file' | 'hidden', string>;
let others: Record<'record' | 'file' | 'hidden', string>;
let link: { id: string; secret: string };
const at = (): string => `${w.inPortal}/view-links`;
async function attach(record: string, field: string, name: string): Promise<string> {
  const form = new FormData();
  form.append('file', new Blob([`inside ${name}`]), `${name}.txt`);
  return (await w.must('ada', 'POST', `${w.records(w.tasks)}/${record}/fields/${field}/attachments`, form)).id;
}
async function job(name: string, client: string): Promise<typeof own> {
  const record = await w.add(w.tasks, { [w.name]: name, [w.notes]: client });
  return { record, file: await attach(record, files, name), hidden: await attach(record, hidden, `hidden ${name}`) };
}
const post = async (path: string, body: object) => {
  const answer = await fetch(`${w.running.url}/api/v1/view/${path}`, { method: 'POST', headers: { origin: w.running.url, 'content-type': 'application/json' }, body: JSON.stringify({ secret: link.secret, ...body }) });
  return { status: answer.status, body: await answer.json() as any };
};
const record = (more: object = {}) => post('record', { pageId: page, item: 0, tableId: w.tasks, recordId: own.record, ...more });
const address = async (more: object = {}): Promise<string> => (await record(more)).body.fields[files][0].url;
const get = async (url: string): Promise<[number, string]> => { const answer = await fetch(new URL(url, w.running.url)); return [answer.status, answer.ok ? await answer.text() : (await answer.json() as any).error.code]; };
const CLOSED = [404, 'notFound'];
const OPEN = [200, 'inside Signs'];
/** After a look at the page, as in the window. */
const make = async (name: string) => {
  const { versions } = await w.must('ada', 'POST', `${at()}/preview`, { pages: [{ pageId: page, extension: true }] });
  return w.must('ada', 'POST', at(), { name, expiresAt: null, pages: [{ ...versions[0], extension: true }] });
};
const update = async (changes: object): Promise<void> => { await w.must('ada', 'POST', '/session/confirm', { password: PASSWORD }); await w.must('ada', 'PATCH', `${at()}/${link.id}`, changes); };

beforeAll(async () => {
  w = await workshop();
  w.db.prepare("INSERT INTO settings (key, value) VALUES ('viewLinks', 'true')").run();
  await w.must('ada', 'POST', '/session/confirm', { password: PASSWORD });
  [files, hidden] = [await w.field(w.tasks, 'Files', 'attachment'), await w.field(w.tasks, 'Hidden files', 'attachment')];
  [own, others] = [await job('Signs', 'Harbour'), await job('Lamps', 'Lantern')];
  const table = { ...TASKS, fields: [...TASKS.fields, { key: 'files', label: 'Files', types: ['attachment'], optional: true }] };
  const extension = await w.extension();
  await w.release(extension, filesWith({ tables: [table, { ...table, key: 'names' }] }));
  const pageOf = (client: string): Promise<string> => {
    const [filter, notes] = [{ filter: when(w.notes, 'is', client) }, { fieldId: w.notes, shown: false }];
    return w.page(w.extensionPage(extension, [
      { key: 'tasks', source: source(w.tasks, [w.name, files, notes], filter), fields: { title: [w.name], files: [files] } }, { key: 'names', source: source(w.tasks, [w.name, notes], filter), fields: { title: [w.name] } },
    ], { version: 2 }), client);
  };
  page = await pageOf('Harbour');
  second = await w.page(list(source(w.tasks, [w.name, files])), 'Everything');
  unlinked = await pageOf('Lantern');
}, 60_000);
beforeEach(async () => {
  await w.must('ada', 'POST', '/session/confirm', { password: PASSWORD });
  link = await make('Harbour');
});

describe('a file on a page with an extension that is opened by link', () => {
  it('has an address of its own for the place on the page, and the fields that are not chosen have none', async () => {
    const { body } = await record();
    expect(Object.keys(body.fields).sort()).toEqual([w.name, files].sort());
    const url = body.fields[files][0].url as string;
    expect(await get(url)).toEqual(OPEN);
    expect(url).toContain('item=0');
    expect((await post('records', { pageId: page, item: 0, tableId: w.tasks, asked: {} })).body.records.map((one: { id: string }) => one.id)).toEqual([own.record]);
  });
  it('is out of reach by another record, field, table, place or page', async () => {
    const elsewhere = (await w.must('ada', 'POST', `${w.inBase}/tables`, { name: 'Elsewhere', fields: [{ name: 'Name', type: 'text', options: {} }] })).id as string;
    for (const more of [{ recordId: others.record }, { tableId: elsewhere }, { item: 2 }, { item: undefined, recordId: others.record }, { pageId: second }, { pageId: unlinked, recordId: others.record }]) expect([more, (await record(more)).status]).toEqual([more, 404]);
    expect((await record({ item: 1 })).body.fields).toEqual({ [w.name]: 'Signs' });
    const url = await address();
    for (const [from, to] of [[own.file, others.file], [own.file, own.hidden], [own.record, others.record], [files, hidden], [files, w.name], ['item=0', 'item=1'], ['&item=0', ''], [page, second], [page, unlinked]] as const) {
      expect(url).toContain(from);
      expect([to, await get(url.replace(from, to))]).toEqual([to, CLOSED]);
    }
    // An address from another link of the same page doesn't carry over either.
    const other = await make('Other');
    expect(await get(url.replace(link.id, other.id))).toEqual(CLOSED);
  });
  it('ends with the link, with a password, and when the extension is taken out of the link', async () => {
    const url = await address();
    await update({ isOn: false });
    expect([await get(url), (await record()).status]).toEqual([CLOSED, 404]);
    await update({ isOn: true });
    expect(await get(url)).toEqual(OPEN);
    await update({ password: 'nine quiet lanterns' });
    expect([await get(url), (await record()).status]).toEqual([CLOSED, 404]);
    // Whoever knows it gets another address. The old one stays void.
    const { pass } = (await post('open', { password: 'nine quiet lanterns' })).body;
    const fresh = await address({ pass });
    expect([fresh === url, await get(fresh), await get(url)]).toEqual([false, OPEN, CLOSED]);
    w.db.prepare('UPDATE view_link_pages SET extension = 0 WHERE link_id = ?').run(link.id);
    expect(await get(fresh)).toEqual(CLOSED);
  });
  it('ends the moment its record belongs to another client', async () => {
    const url = await address();
    await w.change(own.record, { [w.notes]: 'Lantern' });
    expect([await get(url), (await record()).status]).toEqual([CLOSED, 404]);
    await w.change(own.record, { [w.notes]: 'Harbour' });
    expect(await get(url)).toEqual(OPEN);
  });
});
