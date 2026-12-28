import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FilterGroup, Id } from '@sharetable/shared';
import { updateRecords } from '../../src/data/records/write.ts';
import { contentSite } from '../handlers/contentSite.ts';
import type { ContentSite, Member } from '../handlers/contentSite.ts';
import { baseId, gate, p, t, tables, where } from '../records/fixture.ts';
import { Screen, rules } from './screen.ts';

const { projects } = tables;
let site: ContentSite;
let ann: Member;
let ben: Member;
let house: Id<'record'>;
let count = 0;
beforeAll(async () => { site = await contentSite(); });
beforeEach(async () => {
  count += 1;
  ann = await site.member(`Ann${count}`, 'editor');
  ben = await site.member(`Ben${count}`, 'editor');
  house = site.create(projects, { [p.name]: 'House' });
});
const open = async (who: Member): Promise<Screen> => { const screen = await Screen.open(site, who); screen.take(); return screen; };
const say = (text: string) => ann.send('POST', `${projects}/records/${house}/comments`, { text });
const save = (fields: Record<string, unknown>) => { updateRecords(site.store, gate(), { tableId: projects, records: [{ id: house, fields }] }); };

describe('the number of unread notifications', () => {
  it('comes to every open screen of the person, without a base on it and without saying about what', async () => {
    const [one, two, other] = [await open(ben), await open(ben), await open(ann)];
    await say(`@[${ben.id}] Confidential`);
    expect([await one.news(), await two.news(), await other.news()]).toEqual([[{ type: 'inbox', unread: 1 }], [{ type: 'inbox', unread: 1 }], []]);
    expect(one.texts.join()).not.toMatch(/Confidential|House|rec[A-Za-z0-9]{14}/);
    const { upTo } = (await ben.send('GET', '/api/v1/me/inbox')).body;
    expect((await ben.send('POST', '/api/v1/me/inbox/read', { all: true, upTo })).body).toEqual({ unread: 0 });
    expect([await one.news(), await two.news()]).toEqual([[{ type: 'inbox', unread: 0 }], [{ type: 'inbox', unread: 0 }]]);
  });
  it('changes when a record goes out of sight and comes back, and stays silent when nothing changes for this person', async () => {
    rules(site).rows(ben.id, projects, where(p.name, 'doesNotContain', 'secret'));
    await say(`@[${ben.id}]`);
    const screen = await open(ben);
    save({ [p.budget]: 5 });
    expect(await screen.news()).toEqual([]);
    save({ [p.name]: 'secret' });
    expect(await screen.news()).toEqual([{ type: 'inbox', unread: 0 }]);
    save({ [p.budget]: 6 });
    await say(`@[${ben.id}] again`);
    expect(await screen.news(), 'nothing of a hidden record').toEqual([]);
    save({ [p.name]: 'House' });
    expect(await screen.news()).toEqual([{ type: 'inbox', unread: 1 }]);
  });
  it('changes when a linked record gets a name that a rule looks for', async () => {
    const task = site.create(tables.tasks, { [t.title]: 'Paint', [t.mentions]: [house] });
    rules(site).rows(ben.id, tables.tasks, where(t.mentions, 'contains', 'House'));
    await ann.send('POST', `${tables.tasks}/records/${task}/comments`, { text: `@[${ben.id}]` });
    const screen = await open(ben);
    save({ [p.name]: 'Villa' });
    expect(await screen.news()).toEqual([{ type: 'inbox', unread: 0 }]);
    save({ [p.name]: 'House' });
    expect(await screen.news()).toEqual([{ type: 'inbox', unread: 1 }]);
  });
  it('changes on the next day, if a rule says "today", without a commit and without the table on the screen', async () => {
    rules(site).rows(ben.id, projects, { match: 'all', items: [{ fieldId: p.created, operator: 'is', value: { mode: 'today', timeZone: 'Asia/Tokyo' } }] } as FilterGroup);
    await say(`@[${ben.id}]`);
    const screen = await open(ben);
    site.live.check();
    expect(await screen.news()).toEqual([]);
    site.w.wait(25 * 60 * 60_000);
    const now = site.w.accounts.clock();
    site.w.db.prepare('UPDATE sessions SET last_used_at = ?, created_at = ?, expires_at = ?').run(now.toISOString(), now.toISOString(), new Date(now.getTime() + 9e8).toISOString());
    site.live.check();
    expect(await screen.news()).toEqual([{ type: 'inbox', unread: 0 }]);
  });
  it('changes with the rights of the person', async () => {
    await say(`@[${ben.id}]`);
    const screen = await open(ben);
    rules(site).role(ben.id, 'base', baseId, null);
    site.live.accessChanged();
    expect((await screen.news()).filter(({ type }) => type === 'inbox')).toEqual([{ type: 'inbox', unread: 0 }]);
    expect((await ben.send('GET', '/api/v1/me/inbox/count')).body).toEqual({ unread: 0 });
  });
});
