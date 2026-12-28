import { beforeAll, describe, expect, it } from 'vitest';
import type { FilterGroup, Id } from '@sharetable/shared';
import { moment } from '../../src/data/query/moment.ts';
import { updateRecords } from '../../src/data/records/write.ts';
import { contentSite } from '../handlers/contentSite.ts';
import type { ContentSite, Member } from '../handlers/contentSite.ts';
import { gate, p, tables } from '../records/fixture.ts';
import { Screen, rules } from './screen.ts';

const { projects } = tables;
let site: ContentSite;
let eve: Member;
beforeAll(async () => { site = await contentSite(); eve = await site.member('Eve', 'editor'); });
const save = (id: Id<'record'>, name: string) => { updateRecords(site.store, gate(), { tableId: projects, records: [{ id, fields: { [p.name]: name } }] }); };

describe('the time of reading', () => {
  it('always goes up', () => {
    const times = Array.from({ length: 5000 }, moment);
    expect(times.every((time, index) => index === 0 || time > times[index - 1]!)).toBe(true);
    expect(Math.abs(moment() - Date.now())).toBeLessThan(60_000);
  });
  it('puts answers and messages in order', async () => {
    const id = site.create(projects, { [p.name]: 'Roof' });
    const screen = await (await Screen.open(site, eve)).watch({ [projects]: [id] });
    screen.take();
    const read = async (): Promise<number[]> => [
      (await eve.send('POST', `${projects}/records/query`, { pageSize: 10 })).body.readAt, (await eve.send('GET', `${projects}/records/${id}`)).body.readAt,
      (await eve.send('PATCH', `${projects}/records`, { records: [{ id, fields: { [p.budget]: Math.random() } }] })).body.readAt,
    ];
    const before = await read();
    await screen.news();
    save(id, 'Attic');
    await screen.news();
    save(id, 'Cellar');
    let message = 0;
    for (let turn = 0; turn < 50 && !message; turn += 1) { await new Promise((resolve) => { setTimeout(resolve, 5); }); message = screen.takeTimed().at(-1)?.readAt ?? 0; }
    const times = [...before, message, ...await read()];
    expect(times.every((time) => typeof time === 'number')).toBe(true);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });
});

it('a rule with "today" is looked at again on the next day, without a change', async () => {
  const id = site.create(projects, { [p.name]: 'Roof' });
  rules(site).rows(eve.id, projects, { match: 'all', items: [{ fieldId: p.created, operator: 'is', value: { mode: 'today', timeZone: 'UTC' } }] } as FilterGroup);
  const screen = await (await Screen.open(site, eve)).watch({ [projects]: [id] });
  screen.take();
  site.live.check();
  expect(await screen.news()).toEqual([]);
  site.w.wait(25 * 60 * 60_000);
  const now = site.w.accounts.clock();
  site.w.db.prepare('UPDATE sessions SET last_used_at = ?, created_at = ?, expires_at = ?').run(now.toISOString(), now.toISOString(), new Date(now.getTime() + 9e8).toISOString());
  site.live.check();
  expect(await screen.news()).toEqual([{ type: 'access' }]);
  expect((await eve.send('GET', `${projects}/records/${id}`)).code).toBe('notFound');
  site.live.check();
  expect(await screen.news()).toEqual([]);
});
