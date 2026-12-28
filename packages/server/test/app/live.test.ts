import { expect, it } from 'vitest';
import { LIVE_CLOSE } from '@sharetable/shared';
import { newSite } from '../everyRoute/cast.ts';
import type { ActorName, Site } from '../everyRoute/cast.ts';

async function until(what: string, test: () => boolean): Promise<void> {
  const end = performance.now() + 5000;
  while (!test()) {
    if (performance.now() > end) throw new Error(`Waited too long for ${what}`);
    await new Promise((resolve) => { setTimeout(resolve, 5); });
  }
}
/** The base on the screen of this person. */
async function screen(site: Site, actor: ActorName) {
  const { url, headers } = site.as(actor);
  const socket = new (WebSocket as unknown as new (url: string, options: object) => WebSocket)(`${url.replace('http', 'ws')}/api/v1/live`, { headers: { origin: url, ...headers } });
  const seen = { types: [] as string[], closed: 0 };
  socket.onmessage = ({ data }) => { seen.types.push(JSON.parse(String(data)).type); };
  socket.onclose = ({ code }) => { seen.closed = code; };
  await until('ready', () => seen.types.length > 0);
  socket.send(JSON.stringify({ type: 'watch', baseId: site.t.base, tables: [{ tableId: site.t.table, records: [site.t.record] }] }));
  await until('the watch', () => seen.types.includes('watching'));
  seen.types.length = 0;
  return seen;
}

it('a save reaches others, a changed role and group reach everyone, a sign-out ends only its own connection', async () => {
  const site = await newSite();
  const { t, send } = site;
  const [viewer, creator] = [await screen(site, 'viewer'), await screen(site, 'creator')];
  const must = async (...request: Parameters<Site['send']>) => { expect((await send(...request)).status).toBe(200); };

  await must('editor', 'PATCH', `${t.inTable}/records`, { records: [{ id: t.record, fields: { [t.nameField]: 'New' } }] });
  await until('the record', () => viewer.types.length > 0 && creator.types.length > 0);
  expect([viewer.types, creator.types]).toEqual([['records'], ['records']]);

  await must('boss', 'PUT', `/bases/${t.base}/access`, { principal: { type: 'user', id: t.people.neutral }, scope: { level: 'base', id: t.base }, role: 'viewer' });
  await until('the role', () => viewer.types.includes('access') && creator.types.includes('access'));
  viewer.types.length = 0;
  await must('boss', 'PATCH', `/groups/${t.quiet}`, { userIds: [t.people.neutral] });
  await until('the group', () => viewer.types.includes('access'));

  viewer.types.length = creator.types.length = 0;
  await must('creator', 'DELETE', '/session');
  await until('the end', () => creator.closed > 0);
  expect(creator.closed).toBe(LIVE_CLOSE.sessionEnded);
  expect(viewer).toEqual({ types: [], closed: 0 });

  const started = performance.now();
  await site.stop();
  await until('the goodbye', () => viewer.closed > 0);
  expect(viewer.closed).toBe(LIVE_CLOSE.serverStops);
  expect(performance.now() - started).toBeLessThan(3000);
});

it('whoever runs the server sees who has the app open, and nobody else does', async () => {
  const site = await newSite();
  await screen(site, 'viewer');
  await screen(site, 'viewer');
  await screen(site, 'editor');
  const { body } = await site.send('boss', 'GET', '/status');
  expect(body.connected.map(({ windows }: { windows: number }) => windows).sort()).toEqual([1, 2]);
  expect(body.connected.map(({ user }: { user: { id: string } }) => user.id).sort()).toEqual([site.t.people.viewer, site.t.people.editor].sort());
  expect(body).toMatchObject({ awake: 'off', used: { database: expect.any(Number) }, disk: { freeBytes: expect.any(Number) } });
  expect(JSON.stringify(body.connected)).not.toContain('@');
  expect((await site.send('editor', 'GET', '/status')).status).toBe(403);
});
