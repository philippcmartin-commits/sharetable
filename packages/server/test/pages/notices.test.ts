import { beforeEach, describe, expect, it } from 'vitest';
import { APP_PATH, pageAddress } from '@sharetable/shared';
import type { Id, InboxPage, InboxRecord } from '@sharetable/shared';
import { notificationMail } from '../../src/mail/wording.ts';
import { dashboard, list, source, studio, when } from './studio.ts';
import type { Studio } from './studio.ts';

let s: Studio;
let [open, done] = ['', ''] as [string, string];
let guest: Id<'user'>;
beforeEach(async () => {
  s = await studio();
  guest = s.people.get('guest')!;
  open = await s.add(s.tasks, { [s.name]: 'Open one', [s.notes]: 'mine', [s.hours]: 1 });
  done = await s.add(s.tasks, { [s.name]: 'Secret one', [s.notes]: 'theirs', [s.hours]: 9 });
});
const COMMENTS = { allowComments: true };
const mine = (more: object = COMMENTS) => source(s.tasks, [s.name, { fieldId: s.hours, shown: false }], { filter: when(s.hours, 'lt', 5), ...more });
const inbox = (who = 'guest'): Promise<InboxPage> => s.must(who, 'GET', '/me/inbox');
const unread = async (who = 'guest'): Promise<number> => (await s.must(who, 'GET', '/me/inbox/count')).unread;
const say = (record: string, text: string, who = 'ada', door = '') => s.must(who, 'POST', `${s.records(s.tasks)}/${record}/comments${door}`, { text });
const callGuest = (record: string, who = 'ada', door = '') => say(record, `@[${guest}] look`, who, door);
const stored = () => s.db.prepare('SELECT user_id, record_id FROM notifications').all().map((row) => [row['user_id'], row['record_id']]);
const only = (page: InboxPage): InboxRecord => { expect(page.records).toHaveLength(1); return page.records[0]!; };

describe('someone with an interface only', () => {
  it('hears of a comment if a published page with comments shows the record, and is led to that page', async () => {
    const page = await s.page(list(mine()), 'My tasks');
    await callGuest(open);
    const { notTold } = await callGuest(done);
    expect(notTold).toEqual([{ id: guest, name: 'guest' }]);
    expect(stored()).toEqual([[guest, open]]);
    const found = only(await inbox());
    expect(found).toMatchObject({ recordId: open, name: 'Open one', tableName: 'My tasks', page: { interfaceId: s.portal, pageId: page, item: null }, unread: 1 });
    // Nothing of the table and of the fields that the page doesn't show.
    expect(JSON.stringify(found)).not.toMatch(/Tasks|Hours|Notes|mine/);
    expect(await unread()).toBe(1);
  });
  it.each([
    ['a page without comments', async () => { await s.page(list(mine({}))); }],
    ['a draft', async () => { await s.draft(list(mine())); }],
    ['a page of which only the draft has comments', async () => { const id = await s.page(list(mine({}))); await s.save(id, list(mine())); }],
    ['a chart', async () => { await s.page(dashboard({ kind: 'number', measure: { how: 'count', fieldId: null }, source: mine() })); }],
    ['a page of another interface', async () => {
      const other = (await s.must('ada', 'POST', s.all, { name: 'Other' })).id;
      const made = await s.must('ada', 'POST', `${s.all}/${other}/pages`, { name: 'Page', draft: list(mine()) });
      await s.must('ada', 'POST', `${s.all}/${other}/pages/${made.id}/publish`, { ifRevision: made.revision });
    }],
  ])('hears nothing because of %s', async (_, prepare) => {
    await prepare();
    await callGuest(open);
    expect([stored(), await unread(), (await inbox()).records]).toEqual([[], 0, []]);
  });
  it('can mute a record through a page that shows it, and only through such a page', async () => {
    const page = await s.page(list(mine()));
    const at = `${s.records(s.tasks)}/${open}/notifications`;
    expect(await s.must('guest', 'PUT', `${at}?page=${page}`, { level: 'off' })).toMatchObject({ level: 'off', effective: 'off' });
    await callGuest(open);
    expect((await inbox()).records).toEqual([]);
    expect(await s.must('guest', 'PUT', `${at}?page=${page}`, { level: null })).toMatchObject({ level: null });
    await callGuest(open);
    expect(only(await inbox())).toMatchObject({ muted: false });
    for (const path of [at, `${at}?page=${page}&draft=1`, `${s.records(s.tasks)}/${done}/notifications?page=${page}`]) expect((await s.send('guest', 'PUT', path, { level: 'off' })).status, path).toBe(404);
  });
  it('sees and counts an old entry only while a page shows the record', async () => {
    const page = await s.page(list(mine()));
    await callGuest(open);
    expect(await unread()).toBe(1);
    const gone = async () => { expect([await unread(), (await inbox()).records]).toEqual([0, []]); };
    await s.change(open, { [s.hours]: 7 });
    await gone();
    await s.change(open, { [s.hours]: 2 });
    expect(await unread()).toBe(1);
    await s.must('ada', 'DELETE', `${s.at(page)}/publish`);
    await gone();
    // Marking everything as read touches nothing that they can't see.
    expect(await s.must('guest', 'POST', '/me/inbox/read', { all: true, upTo: null })).toEqual({ unread: 0 });
    expect(s.db.prepare('SELECT count(*) AS n FROM notifications WHERE read_at IS NULL').get()?.['n']).toBe(1);
    const { revision } = await s.readDraft(page);
    expect((await s.publish({ id: page, revision })).status).toBe(200);
    expect(await unread()).toBe(1);
    await s.must('ada', 'DELETE', s.inPortal);
    await gone();
  });
  it('hears that a record was given to them only if the page shows that field', async () => {
    const [seen, hidden] = [await s.field(s.tasks, 'Who', 'singleUser', { notify: true }), await s.field(s.tasks, 'Boss', 'singleUser', { notify: true })];
    await s.page(list(source(s.tasks, [s.name, seen, { fieldId: hidden, shown: false }], COMMENTS)));
    await s.change(open, { [hidden]: guest });
    expect(await unread()).toBe(0);
    await s.change(open, { [seen]: guest });
    expect(only(await inbox()).entries).toMatchObject([{ reason: 'assigned', field: { id: seen, name: 'Who' } }]);
    await s.fieldRule('guest', seen, 'hidden');
    await s.signIn('guest');
    expect(await unread()).toBe(0);
  });
  it('gets no name of a record whose page does not show the field with the name', async () => {
    await s.page(list(source(s.tasks, [s.notes, { fieldId: s.name, shown: false }], COMMENTS)));
    await callGuest(open);
    expect(only(await inbox()).name).toBeNull();
  });
  it('comes to the page for one record first, and to the right list of a dashboard', async () => {
    const at = dashboard({ kind: 'list', source: mine({}), layout: { as: 'grid', group: [], rowHeight: 'short' } }, { kind: 'list', source: mine(), layout: { as: 'grid', group: [], rowHeight: 'short' } });
    const board = await s.page(at, 'Board');
    await callGuest(open);
    expect(only(await inbox()).page).toEqual({ interfaceId: s.portal, pageId: board, item: 1 });
    const all = await s.page(list(mine()), 'All');
    expect(only(await inbox()).page).toEqual({ interfaceId: s.portal, pageId: all, item: null });
    const one = await s.page({ type: 'record', source: mine(), buttons: [] }, 'One');
    expect(only(await inbox())).toMatchObject({ tableName: 'One', page: { interfaceId: s.portal, pageId: one, item: null } });
  });
});

describe('a page and the base', () => {
  it('leads whoever sees the record in the base there, and others of the base to the page', async () => {
    await s.person('ben', 'editor');
    await s.role('ben', 'interface', s.portal, 'viewer');
    const page = await s.page(list(mine()));
    const ben = s.people.get('ben')!;
    await say(open, `@[${ben}] hi`);
    const found = only(await inbox('ben'));
    expect([found.page, found.tableName]).toEqual([undefined, 'Tasks']);
    await s.role('ben', 'table', s.tasks, 'none');
    expect(only(await inbox('ben'))).toMatchObject({ tableName: 'Page', page: { pageId: page } });
  });
  it('keeps comments from readers of a page that has none', async () => {
    await say(open, 'Only for colleagues');
    const [without, withThem] = [await s.page(list(mine({}))), await s.page(list(mine()))];
    const { comments: [comment] } = await s.must('guest', 'GET', `${s.records(s.tasks)}/${open}/comments?page=${withThem}`);
    expect(comment.text).toBe('Only for colleagues');
    for (const path of ['', `/${comment.id}/versions`]) {
      const reply = await s.send('guest', 'GET', `${s.records(s.tasks)}/${open}/comments${path}?page=${without}`);
      expect([reply.status, reply.code]).toEqual([403, 'notAllowed']);
      expect(JSON.stringify(reply.body)).not.toContain('colleagues');
    }
  });
});

describe('a mail about a record on a page', () => {
  it('has a link to the page that the server knows, and no name', async () => {
    await s.page(dashboard({ kind: 'list', source: mine(), layout: { as: 'grid', group: [], rowHeight: 'short' } }), 'Board');
    await callGuest(open);
    const { records } = await inbox();
    const { text } = notificationMail(records, [], 'atOnce', { app: 'https://example.com', allowText: false });
    const { page, baseId } = records[0]!;
    const link = pageAddress({ baseId, recordId: records[0]!.recordId, ...page! });
    expect(text).toContain(`  https://example.com${link}\n`);
    expect(link).toMatch(/\?item=0$/);
    expect(APP_PATH.test(link.split('?')[0]!)).toBe(true);
    expect(text).not.toMatch(/Board|Open one|Tasks/);
    for (const wrong of [`/i/${s.portal}`, `/i/${baseId}/${records[0]!.recordId}`]) expect(APP_PATH.test(wrong)).toBe(false);
  });
});
