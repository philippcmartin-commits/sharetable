import { expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { create, from, say, update } from '../automations/running.ts';
import { Screen, until } from '../live/screen.ts';
import type { News } from '../live/screen.ts';
import { office } from './office.ts';
import type { Office } from './office.ts';

/** The base on the screen of this person. */
async function screen(o: Office, who: string, base: string = o.base) {
  const { url, parts: { live } } = o.running;
  const answer = await fetch(`${url}/api/v1/session`, { method: 'POST', headers: { origin: url, 'content-type': 'application/json' }, body: JSON.stringify({ email: `${who}@example.com`, password: PASSWORD }) });
  const cookie = answer.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ');
  const { port } = new URL(url);
  const open = await Screen.open({ port: Number(port), live } as unknown as Parameters<typeof Screen.open>[0], { headers: { origin: `http://127.0.0.1:${port}`, cookie } });
  await open.watch({}, base as Id<'base'>);
  if (open.closed !== null) throw new Error(`Closed with ${open.closed}`);
  open.take();
  return open;
}
const about = (news: readonly News[]) => news.filter(({ type }) => type === 'automationsChanged' || type === 'runChanged' || type === 'inbox');

it('editors and the history follow, and only people who may see automations hear anything', async () => {
  const o = await office();
  await o.person('carl', 'creator');
  await o.person('dana', 'viewer', { builds: true });
  const [ada, dana, carl] = [await screen(o, 'ada'), await screen(o, 'dana'), await screen(o, 'carl')];
  const { id } = await o.must('ada', 'POST', o.all, { name: 'A' });
  expect(about(await ada.news())).toEqual([{ type: 'automationsChanged', baseId: o.base }]);
  expect(about(await dana.news())).toEqual([{ type: 'automationsChanged', baseId: o.base }]);

  await o.draft(id, { trigger: { type: 'recordCreated', tableId: o.tasks }, steps: [create(o.log, { [o.entry]: say('x') })] });
  await o.must('ada', 'POST', `${o.all}/${id}/publish`, { andSwitchOn: true });
  await ada.news();
  await dana.news();
  await o.add(o.tasks, {});
  await o.settled();
  const [run] = await o.runs();
  for (const open of [ada, dana]) {
    const told = about(await open.news());
    expect(told.length).toBeGreaterThan(0);
    for (const one of told) expect(one).toEqual({ type: 'runChanged', baseId: o.base, runs: [{ automationId: id, runId: run?.id }] });
  }
  expect(about(await carl.news())).toEqual([]);
  expect(carl.texts.join()).not.toContain(id);
});

it('a screen with another base hears nothing, and more than 50 runs at once are not named', async () => {
  const o = await office();
  const other = (await o.must('ada', 'POST', `/workspaces/${o.workspaceId}/bases`, { name: 'Other', timeZone: 'UTC' })).id;
  await o.automation({ type: 'recordCreated', tableId: o.tasks }, [create(o.log, { [o.entry]: say('x') })]);
  const [here, there] = [await screen(o, 'ada'), await screen(o, 'ada', other)];
  // In one turn, so that all of them are one delivery.
  const add = () => o.must('ada', 'POST', o.records(o.tasks), { records: Array.from({ length: 50 }, () => ({ fields: {} })) });
  await Promise.all([add(), add()]);
  await o.settled();
  expect(about(await here.news())).toContainEqual({ type: 'runChanged', baseId: o.base, runs: [] });
  expect(about(await there.news())).toEqual([]);
});

it('the number in the inbox of an Owner goes up when a run fails', async () => {
  const o = await office();
  await o.automation({ type: 'recordCreated', tableId: o.tasks }, [update(o.tasks, from('trigger', 'cells', o.name), { [o.name]: say('x') })]);
  const ada = await screen(o, 'ada');
  await o.add(o.tasks, { [o.name]: 'House' });
  const found: News[] = [];
  await until('the number', () => { found.push(...ada.take()); return found.some((one) => one.type === 'inbox'); });
  expect(found).toContainEqual({ type: 'inbox', unread: 1, again: true });
  // It stands there unread already, so only this tells an open list that it is old.
  await o.add(o.tasks, { [o.name]: 'Garden' });
  const later: News[] = [];
  await until('the second one', () => { later.push(...ada.take()); return later.some((one) => one.type === 'inbox'); });
  expect(later).toContainEqual({ type: 'inbox', unread: 1, again: true });
});
