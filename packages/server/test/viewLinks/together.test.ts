import { beforeEach, describe, expect, it } from 'vitest';
import type { PageDraft } from '@sharetable/shared';
import type { Reply } from '../app/client.ts';
import { meant } from '../pages/meant.ts';
import { list, source, when } from '../pages/studio.ts';
import { shop } from './shop.ts';
import type { Shop } from './shop.ts';

/**
 * Two checks stand around the same changes: which tables open to people with an interface only (`access/opening.ts`), and which pages strangers go on seeing
 * (`data/viewLinks/approvals.ts`). The guest has the interface and no limit. Dora builds pages and may not share them.
 */
let s: Shop;
let link: { id: string; secret: string };
beforeEach(async () => { s = await shop(); await s.person('dora', 'creator'); link = await s.linkTo(); }, 60_000);
const stored = () => s.db.prepare('SELECT p.page_id, p.approved, p.approved_whole, l.is_on FROM view_link_pages p JOIN view_links l ON l.id = p.link_id WHERE l.is_trial = 0 ORDER BY p.page_id').all();
const isOpen = async () => (await s.look(link.secret)).status === 200;
const everyone = { type: 'everyone' };

/** First without a word about open tables, then with it. */
async function refusedThenDone(change: (more: { open?: string[] }) => Promise<Reply>): Promise<void> {
  const before = stored();
  const refusal = await change({});
  expect([refusal.status, refusal.body.error?.path?.[0]]).toEqual([409, 'open']);
  expect(stored()).toEqual(before);
  expect(await isOpen()).toBe(true);
  expect((await meant(change)).status).toBe(200);
}
const shows = async (config: object, who: string): Promise<PageDraft> => { const { status, body } = await s.save(s.jobsPage, config, who); expect(status).toBe(200); return body; };
const publish = (draft: Pick<PageDraft, 'id' | 'revision'>, who: string) => (more: object) => s.send(who, 'POST', `${s.at(draft.id)}/publish`, { ifRevision: draft.revision, ...more });

describe('a change that is refused because it opens a table leaves the links as they were, and one that is done settles them', () => {
  it('publishing', async () => {
    await refusedThenDone(publish(await shows(list(s.jobs({ filter: null })), 'dora'), 'dora'));
    expect(await isOpen()).toBe(false);
  });
  it('taking a rule for everyone away', async () => {
    await s.must('ada', 'PUT', `${s.inBase}/record-rules`, { principal: everyone, tableId: s.tasks, records: when(s.name, 'is', 'Roof') });
    const names = async () => (await s.records(link.secret)).body.records.length;
    expect(await names()).toBe(1);
    const { id } = s.db.prepare('SELECT id FROM record_rules').get() as { id: string };
    await refusedThenDone(({ open }) => s.send('ada', 'DELETE', `${s.inBase}/rules/${id}${open ? `?open=${open.join(',')}` : ''}`));
    // Ada may share, so what she does is a yes.
    expect([await isOpen(), await names()]).toEqual([true, 2]);
  });
  it('bringing back a field, a page and the interface', async () => {
    await meant(publish(await shows(list(source(s.tasks, [s.name, s.owner])), 'ada'), 'ada'));
    await s.must('ada', 'DELETE', `${s.inBase}/tables/${s.tasks}/fields/${s.owner}`);
    expect(await isOpen()).toBe(true);
    const back = (id: string) => (more: object) => s.send('dora', 'POST', `${s.inBase}/trash/restore`, { id, ...more });
    await refusedThenDone(back(s.owner));
    expect(await isOpen()).toBe(false);
    for (const [at, id] of [[s.at(s.jobsPage), s.jobsPage], [s.inPortal, s.portal]] as const) {
      await s.must('ada', 'DELETE', at);
      const before = stored();
      expect((await back(id)({})).body.error?.path?.[0]).toBe('open');
      expect(stored()).toEqual(before);
      expect((await meant(back(id))).status).toBe(200);
      expect(stored()).toMatchObject([{ is_on: 0 }]);
      await s.update(link.id, { isOn: true, pages: await s.seen([s.jobsPage]) });
      expect(await isOpen()).toBe(true);
    }
  });
});

describe('the plan for publishing', () => {
  const plan = async (draft: Pick<PageDraft, 'id' | 'revision'>, who: string) => (await s.must(who, 'POST', `${s.at(draft.id)}/publish/plan`, { ifRevision: draft.revision })).links;
  it('says what it means for links in the same answer, and changes nothing', async () => {
    const wider = await shows(list(s.jobs({ filter: null })), 'dora');
    const before = stored();
    expect([await plan(wider, 'ada'), await plan(wider, 'dora')]).toEqual(['shown', 'leftOut']);
    expect(stored()).toEqual(before);
    // What it said is what happens.
    await meant(publish(wider, 'dora'));
    expect([await isOpen(), await plan(await s.readDraft(s.jobsPage), 'ada')]).toEqual([false, 'leftOut']);
  });
  it('says nothing if nothing changes for them, or the page is in no link that is on', async () => {
    expect(await plan(await s.readDraft(s.jobsPage), 'dora')).toBeNull();
    expect(await plan(await s.draft(list(s.jobs()), 'dora', 'Another'), 'dora')).toBeNull();
    const wider = await shows(list(s.jobs({ filter: null })), 'dora');
    await s.update(link.id, { isOn: false });
    expect(await plan(wider, 'dora')).toBeNull();
  });
});

it('whoever limits a group reads which of the tables a link shows all the same, as long as it is open', async () => {
  const byLink = async () => ((await s.must('ada', 'GET', `${s.inPortal}/sharing`)).byLink as string[]).toSorted();
  expect(await byLink()).toEqual([s.tasks]);
  await meant(publish(await shows(list(source(s.tasks, [s.name, s.owner])), 'ada'), 'ada'));
  expect(await byLink()).toEqual([s.tasks, s.clients].toSorted());
  await s.update(link.id, { expiresAt: new Date(s.clock.ms + 1000).toISOString() });
  s.clock.ms += 2000;
  expect(await byLink()).toEqual([]);
  s.clock.ms -= 2000;
  await s.update(link.id, { isOn: false });
  expect(await byLink()).toEqual([]);
});
