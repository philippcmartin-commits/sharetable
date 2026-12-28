import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Id, LiveDoor } from '@sharetable/shared';
import { Turns } from '../../src/data/query/turns.ts';
import type { ContentSite } from '../handlers/contentSite.ts';
import { Screen, until } from '../live/screen.ts';
import type { News } from '../live/screen.ts';
import { dashboard, list, source, studio, when } from './studio.ts';
import type { Studio } from './studio.ts';

type Watched = { tableId: Id<'table'>; records?: string[]; door?: LiveDoor };
let s: Studio;
let [low, high] = ['', ''] as [string, string];
beforeEach(async () => {
  s = await studio();
  low = await s.add(s.tasks, { [s.name]: 'Low', [s.notes]: 'n1', [s.hours]: 1 });
  high = await s.add(s.tasks, { [s.name]: 'High', [s.notes]: 'n2', [s.hours]: 9 });
});
afterEach(() => { vi.restoreAllMocks(); });
const upTo5 = (more: object = {}) => source(s.tasks, [s.name, { fieldId: s.hours, shown: false }], { filter: when(s.hours, 'lt', 5), ...more });
/** A screen of this person, and what the server says about this watch. */
async function screen(who: string, ...tables: Watched[]) {
  const { parts, url } = s.running;
  const port = Number(new URL(url).port);
  const open = await Screen.open({ live: parts.live, port } as ContentSite, { headers: { cookie: s.cookieOf(who), origin: `http://127.0.0.1:${port}` } });
  const watch = async (...wanted: Watched[]): Promise<News[]> => { open.take(); await open.watchAll(wanted.map((one) => ({ records: [], ...one })), s.base as Id<'base'>); return open.news(); };
  return { open, first: await watch(...tables), watch, news: () => open.news() };
}
const fields = (id: string, now: object) => ({ id, fields: now });
const records = (tableId: string, door: LiveDoor | undefined, changed: object[], gone: string[] = []) => ({ type: 'records', tableId, ...(door ? { door } : {}), changed: changed.map((one) => expect.objectContaining(one)), gone });
const interfaces = () => ({ type: 'interfaces', baseId: s.base });

describe('a table watched through a page', () => {
  it('tells only records and fields of the page, and says for which door', async () => {
    const door = { page: await s.page(list(upTo5())) };
    const guest = await screen('guest', { tableId: s.tasks, door, records: [low, high] });
    expect(guest.open.freshPages).toEqual([{ tableId: s.tasks, door }]);
    expect(guest.first).toEqual([records(s.tasks, door, [], [high])]);
    await s.change(high, { [s.name]: 'Higher', [s.notes]: 'secret' });
    expect(await guest.news()).toEqual([]);
    await s.change(low, { [s.name]: 'Lower', [s.notes]: 'secret' });
    expect(await guest.news()).toEqual([records(s.tasks, door, [fields(low, { [s.name]: 'Lower' })])]);
    await s.change(low, { [s.hours]: 8 });
    await s.change(high, { [s.hours]: 2 });
    expect((await guest.news()).flatMap((one) => (one.type === 'records' ? [...one.changed.map(({ id }) => id), ...one.gone] : [one.type])).sort()).toEqual([low, high].sort());
    expect(guest.open.texts.join()).not.toMatch(/secret|"n[12]"/);
  });
  it('is told for each of several doors on its own, the base among them', async () => {
    const one = { page: await s.page(list(upTo5())) };
    const board = await s.page(dashboard({ kind: 'list', source: source(s.tasks, [s.notes]), layout: { as: 'grid', group: [], rowHeight: 'short' } }, { kind: 'number', source: upTo5(), measure: { how: 'count', fieldId: null } }));
    const [first, second] = [{ page: board, item: 0 }, { page: board, item: 1 }];
    const ada = await screen('ada', { tableId: s.tasks, records: [low, high] }, { tableId: s.tasks, door: one, records: [low] }, { tableId: s.tasks, door: first }, { tableId: s.tasks, door: second });
    await s.change(high, { [s.notes]: 'new' });
    const all = await ada.news();
    expect(all).toEqual([records(s.tasks, undefined, [{ id: high }]), records(s.tasks, first, [fields(high, { [s.notes]: 'new' })])]);
    await s.change(low, { [s.hours]: 7 });
    expect(await ada.news()).toEqual([records(s.tasks, undefined, [{ id: low }]), records(s.tasks, one, [], [low]), records(s.tasks, first, [{ id: low }])]);
    // Only one door is left; the others are over.
    await ada.watch({ tableId: s.tasks, door: first });
    await s.change(low, { [s.hours]: 1 });
    expect(await ada.news()).toEqual([records(s.tasks, first, [{ id: low }])]);
  });
  it.each([
    ['the base', async () => undefined],
    ['a page nobody published', async () => ({ page: (await s.draft(list(upTo5()))).id })],
    ['the draft of a published page', async () => ({ page: await s.page(list(upTo5())), draft: '1' as const })],
    ['a place that the page does not have', async () => ({ page: await s.page(list(upTo5())), item: 0 })],
    ['a form page', async () => ({ page: await s.page({ type: 'form', tableId: s.tasks, title: '', intro: '', thanks: '', fields: [{ fieldId: s.name, required: false, showIf: null, linkChoices: null }] }) })],
  ])('says nothing through %s to someone with the interface only', async (_, make) => {
    const door = await make();
    const guest = await screen('guest', { tableId: s.tasks, ...(door ? { door } : {}), records: [low, high] });
    expect(guest.first).toEqual([records(s.tasks, door, [], [low, high])]);
    await s.change(low, { [s.name]: 'X' });
    await s.must('ada', 'POST', `${s.records(s.tasks)}/${low}/comments`, { text: 'hi' });
    await s.must('ada', 'PATCH', `${s.inBase}/tables/${s.tasks}`, { name: 'Renamed' });
    expect(await guest.news()).toEqual([]);
  });
  it('refuses a door that is none', async () => {
    const { open } = await screen('guest');
    open.send({ type: 'watch', baseId: s.base, tables: [{ tableId: s.tasks, records: [], door: { item: 1 } }] });
    await until('the end', () => open.closed);
    expect(open.closed).toBe(4400);
  });
  it('tells of comments only through a page that has them', async () => {
    const [withThem, without] = [{ page: await s.page(list(upTo5({ allowComments: true }))) }, { page: await s.page(list(upTo5())) }];
    const guest = await screen('guest', { tableId: s.tasks, door: withThem }, { tableId: s.tasks, door: without });
    for (const id of [low, high]) await s.must('ada', 'POST', `${s.records(s.tasks)}/${id}/comments`, { text: 'hi' });
    expect(await guest.news()).toEqual([{ type: 'comments', tableId: s.tasks, recordId: low, count: 1, door: withThem }]);
  });
  it('says "fetch again" when a name changed by which the page groups without showing it', async () => {
    const link = await s.link(s.tasks, s.log, 'Project');
    const project = await s.add(s.log, { [s.entry]: 'House' });
    await s.change(low, { [link]: [project] });
    const chart = (more: object) => dashboard({ kind: 'chart', shape: 'bar', measure: { how: 'count', fieldId: null }, groupBy: link, splitBy: null, interval: null, source: source(s.tasks, [{ fieldId: link, shown: false }, s.name], more) });
    const door = { page: await s.page(chart({})), item: 0 };
    const onlyFilter = { page: await s.page(list(source(s.tasks, [s.name, { fieldId: link, shown: false }], { filter: when(link, 'isNotEmpty') }))) };
    const guest = await screen('guest', { tableId: s.tasks, door }, { tableId: s.tasks, door: onlyFilter });
    await s.change(project, { [s.entry]: 'Garden' }, 'ada', s.log);
    expect(await guest.news()).toEqual([{ type: 'table', tableId: s.tasks, door }]);
  });
});

describe('interfaces that change', () => {
  it('are told to those who can open them, drafts only to builders', async () => {
    const page = await s.page(list(upTo5()));
    await s.person('stranger', null);
    // Ben has a role on the whole base, so he can open the interfaces in it, but not build them.
    await s.person('ben', 'editor');
    const all = await Promise.all(['guest', 'ada', 'ben', 'stranger'].map((who) => screen(who, ...(who === 'guest' ? [{ tableId: s.tasks, door: { page } }] : []))));
    const [guest] = all;
    const news = async () => { const found: unknown[] = []; for (const one of all) found.push((await one.news()).map(({ type }) => type)); return found; };
    const said = ['interfaces'];
    await s.save(page, list(upTo5(), { description: 'New' }));
    expect(await news()).toEqual([[], said, [], []]);
    expect((await s.publish({ id: page, revision: (await s.readDraft(page)).revision })).status).toBe(200);
    expect(await news()).toEqual([said, said, said, []]);
    await s.must('ada', 'PATCH', s.at(page), { name: 'Other name' });
    expect(await news()).toEqual([said, said, said, []]);
    await s.must('ada', 'PATCH', s.inPortal, { name: 'Client portal' });
    expect(await news()).toEqual([said, said, said, []]);
    const other = (await s.must('ada', 'POST', s.all, { name: 'Other' })).id;
    await s.must('ada', 'DELETE', `${s.all}/${other}`);
    expect((await news()).filter((_, index) => index === 0 || index === 3)).toEqual([[], []]);
    expect(guest!.open.texts.join()).not.toContain(other);
  });
  it('"access" when a page is taken back or shows other records, and nothing of it afterwards', async () => {
    const page = await s.page(list(upTo5()));
    const guest = await screen('guest', { tableId: s.tasks, door: { page }, records: [low] });
    await s.save(page, list(upTo5({ filter: when(s.hours, 'gt', 5) })));
    expect(await guest.news()).toEqual([]);
    await s.publish({ id: page, revision: (await s.readDraft(page)).revision });
    expect(await guest.news()).toEqual([{ type: 'access' }]);
    await s.change(low, { [s.name]: 'Unseen' });
    expect(await guest.news()).toEqual([]);
    await s.must('ada', 'DELETE', `${s.at(page)}/publish`);
    expect(await guest.news()).toEqual([{ type: 'access' }]);
    await s.change(high, { [s.name]: 'Unseen too' });
    expect([await guest.news(), guest.open.texts.join().includes('Unseen')]).toEqual([[], false]);
    await s.must('ada', 'DELETE', s.inPortal);
    expect(await guest.news()).toEqual([{ type: 'access' }]);
  });
  it('"structure" when a field on the open page got another name, and nothing for a field that is not on it', async () => {
    const page = await s.page(list(upTo5()));
    const guest = await screen('guest', { tableId: s.tasks, door: { page } });
    const rename = (id: string) => s.must('ada', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${id}`, { dryRun: false, field: { name: `N${id.slice(3, 9)}`, type: 'text', options: {} } });
    await rename(s.notes);
    expect(await guest.news()).toEqual([]);
    await rename(s.name);
    expect(await guest.news()).toEqual([{ type: 'structure', baseId: s.base }]);
  });
  it('say nothing to someone who names a page or a draft that is closed to them', async () => {
    const page = await s.page(list(upTo5()));
    await s.person('stranger', null);
    const [guest, stranger] = [await screen('guest', { tableId: s.tasks, door: { page, draft: '1' } }), await screen('stranger', { tableId: s.tasks, door: { page } })];
    await s.save(page, list(upTo5(), { description: 'New' }));
    expect([await guest.news(), await stranger.news()]).toEqual([[], []]);
    await s.publish({ id: page, revision: (await s.readDraft(page)).revision });
    expect(await stranger.news()).toEqual([]);
  });
  it('are not forgotten when records are saved while the news are worked out', async () => {
    const page = await s.page(list(upTo5()));
    const guest = await screen('guest', { tableId: s.tasks, door: { page } });
    let breaks = 0;
    vi.spyOn(Turns.prototype, 'due').mockReturnValue(true);
    vi.spyOn(Turns.prototype, 'next').mockImplementation(async () => { breaks += 1; if (breaks === 1) s.saveNow(low as Id<'record'>, { [s.name]: 'Second' }); await Promise.resolve(); });
    await s.must('ada', 'PATCH', s.at(page), { name: 'Other name' });
    s.saveNow(low as Id<'record'>, { [s.name]: 'First' });
    const news = await guest.news();
    expect(news).toContainEqual(interfaces());
    expect(news.at(-1)).toMatchObject({ changed: [{ fields: { [s.name]: 'Second' } }] });
  });
  it('change the number at the bell', async () => {
    const page = await s.page(list(upTo5({ allowComments: true })));
    const guest = await screen('guest');
    await s.must('ada', 'POST', `${s.records(s.tasks)}/${low}/comments`, { text: `@[${s.people.get('guest')}]` });
    expect(await guest.news()).toEqual([{ type: 'inbox', unread: 1 }]);
    await s.must('ada', 'DELETE', `${s.at(page)}/publish`);
    expect(await guest.news()).toEqual([interfaces(), { type: 'inbox', unread: 0 }]);
  });
});
