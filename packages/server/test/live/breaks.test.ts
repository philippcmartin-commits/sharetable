import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIVE_CLOSE } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { Turns } from '../../src/data/query/turns.ts';
import { recalculate } from '../../src/data/calculation/recalculate.ts';
import { deleteRecords, updateRecords } from '../../src/data/records/write.ts';
import { contentSite } from '../handlers/contentSite.ts';
import type { ContentSite, Member } from '../handlers/contentSite.ts';
import { baseId, gate, p, t, tables, where } from '../records/fixture.ts';
import { Screen, brief, changedIn, rules, until } from './screen.ts';

type RecordId = Id<'record'>;
const { projects, tasks } = tables;
const all = gate();
let site: ContentSite;
let ben: Member;
let rule: ReturnType<typeof rules>;
let count = 0;
beforeAll(async () => { site = await contentSite({ recalculate, live: { comparedAtOnce: 3 } }); rule = rules(site); });
beforeEach(async () => { count += 1; ben = await site.member(`Ben${count}`, 'editor'); });
afterEach(() => { vi.restoreAllMocks(); });
const make = (tableId: Id<'table'>, fields: Record<string, unknown>): RecordId => site.create(tableId, fields);
const save = (tableId: Id<'table'>, id: RecordId, fields: Record<string, unknown>) => { updateRecords(site.store, all, { tableId, records: [{ id, fields }] }); };
const open = async (who: Member, watched: Partial<Record<Id<'table'>, readonly string[]>>): Promise<Screen> => {
  const screen = await (await Screen.open(site, who)).watch(watched);
  screen.take();
  return screen;
};
/** From now on there is a break before each record, and this happens in it. */
function inBreaks(work: (turn: number) => void): { count: number } {
  const breaks = { count: 0 };
  vi.spyOn(Turns.prototype, 'due').mockReturnValue(true);
  vi.spyOn(Turns.prototype, 'next').mockImplementation(async () => { breaks.count += 1; work(breaks.count); await Promise.resolve(); });
  return breaks;
}

describe('what happens in a break while news are worked out', () => {
  it('counts: a role taken away, and nothing from before is sent', async () => {
    const id = make(projects, { [p.name]: 'Roof' });
    const screen = await open(ben, { [projects]: [id] });
    inBreaks((turn) => { if (turn === 1) rule.role(ben.id, 'base', baseId, 'none'); });
    save(projects, id, { [p.name]: 'Attic' });
    expect(await screen.news()).toEqual([{ type: 'access' }]);
    expect(screen.texts.join()).not.toContain('Attic');
  });
  it('counts: a session that ended', async () => {
    const id = make(projects, { [p.name]: 'Roof' });
    const screen = await open(ben, { [projects]: [id] });
    inBreaks((turn) => { if (turn === 1) site.w.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(ben.id); });
    save(projects, id, { [p.name]: 'Attic' });
    await until('the end', () => screen.closed !== null);
    expect([screen.closed, screen.take()]).toEqual([LIVE_CLOSE.sessionEnded, []]);
  });
  it('counts: records saved and deleted, which are told once and as they are at the end', async () => {
    const [one, two] = [make(projects, { [p.name]: 'One' }), make(projects, { [p.name]: 'Two' })];
    const screen = await open(ben, { [projects]: [one, two] });
    inBreaks((turn) => { if (turn === 1) { save(projects, one, { [p.name]: 'Last' }); deleteRecords(site.store, all, { tableId: projects, ids: [two] }); } });
    save(projects, one, { [p.name]: 'First' });
    save(projects, two, { [p.name]: 'First' });
    const news = await screen.news();
    expect(brief(news)).toEqual([[projects, [one], [two]]]);
    expect(changedIn(news, projects)[0]?.fields[p.name]).toBe('Last');
  });
  it('does not keep the news away for ever', async () => {
    const [id, other] = [make(projects, { [p.name]: 'Roof' }), make(tasks, { [t.title]: 'Dig' })];
    const screen = await open(ben, { [projects]: [id] });
    let isOver = false;
    const breaks = inBreaks((turn) => { if (!isOver) save(tasks, other, { [t.title]: `Dig ${turn}` }); });
    save(projects, id, { [p.name]: 'Attic' });
    await until('the news', () => changedIn(screen.waiting, projects).length > 0);
    isOver = true;
    expect(breaks.count).toBeGreaterThan(1);
    expect(site.liveLogs).toEqual([]);
  });
});

describe('a new name of a record that many others show', () => {
  /** A project that five tasks mention. */
  const hub = () => {
    const project = make(projects, { [p.name]: 'Hub' });
    return { project, jobs: Array.from({ length: 5 }, (_, index) => make(tasks, { [t.title]: `Job ${index}`, [t.mentions]: [project] })) };
  };
  it('is "table" above the limit, and nothing for whoever does not see the name', async () => {
    const other = await site.member(`Cai${count}`, 'editor');
    rule.field(other.id, p.name, 'hidden');
    const { project, jobs } = hub();
    const screens = [await open(ben, { [tasks]: jobs }), await open(other, { [tasks]: jobs })];
    save(projects, project, { [p.name]: 'Hub 2' });
    expect(await screens[0]!.news()).toEqual([{ type: 'table', tableId: tasks }]);
    expect(await screens[1]!.news()).toEqual([]);
    for (const id of jobs.slice(3)) save(tasks, id, { [t.mentions]: [] });
    for (const screen of screens) await screen.news();
    save(projects, project, { [p.name]: 'Hub 3' });
    expect(changedIn(await screens[0]!.news(), tasks).map((record) => record.id).sort()).toEqual(jobs.slice(0, 3).sort());
    expect(await screens[1]!.news()).toEqual([]);
  });
  it('takes away each record that a rule no longer allows, also above the limit and where the name is hidden', async () => {
    rule.field(ben.id, p.name, 'hidden');
    rule.field(ben.id, t.mentions, 'hidden');
    rule.rows(ben.id, tasks, where(t.mentions, 'doesNotContain', 'secret'));
    const { project, jobs } = hub();
    const screen = await open(ben, { [tasks]: jobs });
    save(projects, project, { [p.name]: 'secret' });
    const [message] = brief(await screen.news()) as [string, string[], string[]][];
    expect([message?.[1], [...message?.[2] ?? []].sort()]).toEqual([[], [...jobs].sort()]);
  });
});
