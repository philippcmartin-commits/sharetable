import { request } from 'node:http';
import type { IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LIVE_CLOSE, LIVE_LIMITS, newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { updateRecords } from '../../src/data/records/write.ts';
import { createToken, updateUser } from '../../src/accounts/index.ts';
import { contentSite } from '../handlers/contentSite.ts';
import type { ContentSite, Member } from '../handlers/contentSite.ts';
import { baseId, gate, p, t, tables } from '../records/fixture.ts';
import { grantInstallation } from '../accounts/world.ts';
import { FakeSocket } from './fakeSocket.ts';
import { Screen, changedIn, pause, rules, until } from './screen.ts';

const { projects, tasks } = tables;
const all = gate();
let site: ContentSite;
let ben: Member;
let count = 0;
beforeAll(async () => { site = await contentSite({ live: { checkEveryMs: 120, connectionsPerPerson: 3, messagesPerMinute: 30, unsentBytes: 100_000, stalledMs: 150, closeMs: 200, connections: 6 } }); });
beforeEach(async () => { count += 1; ben = await site.member(`Ben${count}`, 'editor'); });
const save = (tableId: Id<'table'>, id: Id<'record'>, fields: Record<string, unknown>) => { updateRecords(site.store, all, { tableId, records: [{ id, fields }] }); };

/** The upgrade by hand: a status that is not 101 can't be seen through a WebSocket. */
function shake(headers: Record<string, string>, path = '/api/v1/live', port = site.port): Promise<{ status: number; code: string | undefined; socket: Socket | null }> {
  return new Promise((resolve, reject) => {
    const sent = request({ port, host: '127.0.0.1', path, agent: false, headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': Buffer.alloc(16, 1).toString('base64'), ...headers } });
    sent.on('upgrade', (answer: IncomingMessage, socket: Socket) => { socket.on('error', () => {}); resolve({ status: answer.statusCode ?? 0, code: undefined, socket }); });
    // Whoever is turned away must not keep an open socket either.
    sent.on('response', async (answer: IncomingMessage) => {
      await until('the end of the socket', () => answer.socket.destroyed || answer.socket.readableEnded);
      let text = '';
      for await (const chunk of answer) text += String(chunk);
      resolve({ status: answer.statusCode ?? 0, code: text.startsWith('{') ? JSON.parse(text).error?.code : undefined, socket: null });
    });
    sent.on('error', reject);
    sent.end();
  });
}

describe('the door', () => {
  it('lets only a signed-in person from our own page in', async () => {
    const { origin, cookie } = ben.headers as { origin: string; cookie: string };
    const tries: [Record<string, string>, number, string | undefined][] = [
      [{ cookie }, 403, 'wrongCsrfToken'], [{ cookie, origin: 'http://evil.example' }, 403, 'wrongCsrfToken'], [{ cookie, origin: 'null' }, 403, 'wrongCsrfToken'],
      [{ cookie, origin: origin.replace('http', 'https') }, 403, 'wrongCsrfToken'], [{ cookie, origin: 'http://evil.example', host: 'evil.example' }, 400, 'invalidRequest'],
      [{ origin }, 401, 'notSignedIn'], [{ origin, cookie: 'session=wrong' }, 401, 'notSignedIn'],
      [{ origin, cookie, authorization: `Bearer ${'x'.repeat(40)}` }, 401, 'notSignedIn'],
    ];
    for (const [headers, status, code] of tries) expect(await shake(headers), JSON.stringify(headers)).toMatchObject({ status, code });
    const { socket } = await shake({ origin, cookie });
    expect(socket).not.toBeNull();
    socket?.destroy();
    expect(JSON.stringify([site.logs, site.liveLogs])).not.toMatch(new RegExp(`${cookie.slice(8)}|${ben.id}`));
    expect(site.logs.some((entry) => entry.route === 'live' && entry.status === 101)).toBe(true);
  });
  it('is no way in for a valid token', async () => {
    for (const permission of ['record.read', 'token.create'] as const) site.w.allow(ben.id, permission, baseId);
    // For the content, where the rights are those of the database.
    site.w.db.prepare("INSERT INTO separate_grants (id, principal_type, principal_id, scope_level, scope_id, permission, created_at) VALUES (?, 'user', ?, 'base', ?, 'token.create', 't')").run(newId('grant'), ben.id, baseId);
    const { secret } = createToken(site.w.accounts, { actor: { kind: 'user', userId: ben.id, sessionId: newId('session') }, address: null }, { name: 'T', baseIds: [baseId], canWrite: true });
    expect((await fetch(`${ben.headers['origin']}/api/v1/bases/${baseId}/tables/${projects}/records/${site.create(projects, {})}`, { headers: { authorization: `Bearer ${secret}` } })).status).toBe(200);
    const answer = await shake({ origin: ben.headers['origin'] ?? '', cookie: ben.headers['cookie'] ?? '', authorization: `Bearer ${secret}` });
    expect([401, 403]).toContain(answer.status);
    expect((await shake({ origin: ben.headers['origin'] ?? '', authorization: `Bearer ${secret}` })).status).toBe(answer.status);
  });
  it('is closed until a required second factor is set up, also for those who are in', async () => {
    const screen = await Screen.open(site, ben);
    const setting = site.w.db.prepare("INSERT INTO settings (key, value) VALUES ('requireSecondFactor', ?) ON CONFLICT DO UPDATE SET value = excluded.value");
    setting.run('true');
    try {
      expect(await shake(ben.headers)).toMatchObject({ status: 401, code: 'secondFactorNeeded' });
      await until('the end', () => screen.closed === LIVE_CLOSE.sessionEnded);
    } finally { setting.run('false'); }
  });
  it('is the only address that takes a WebSocket, and takes nothing else', async () => {
    expect(await shake(ben.headers, '/api/v1/workspaces')).toMatchObject({ status: 404, code: 'notFound' });
    expect(await shake(ben.headers, '/nothing')).toMatchObject({ status: 404 });
    expect((await ben.send('GET', '/api/v1/live')).code).toBe('notFound');
  });
  it('has room for a few connections per person and a number in total', async () => {
    // Of its own, because with checks this quick a busy computer loses a connection now and then, and that makes room for one more.
    const roomy = await contentSite({ live: { connectionsPerPerson: 3, connections: 6 } });
    const eve = await roomy.member('Eve', 'editor');
    const own: Screen[] = [];
    for (let index = 0; index < 4; index += 1) own.push(await Screen.open(roomy, eve));
    expect(own.map((screen) => screen.closed)).toEqual([null, null, null, LIVE_CLOSE.tooMany]);
    own[0]!.socket.close();
    await until('the end', () => own[0]!.closed !== null);
    expect((await Screen.open(roomy, eve)).closed).toBeNull();
    const others = [await roomy.member('Cai', null), await roomy.member('Dan', null)];
    const more = [];
    for (const who of [others[0]!, others[0]!, others[0]!, others[1]!]) more.push((await Screen.open(roomy, who)).closed);
    expect(more).toEqual([null, null, null, LIVE_CLOSE.tooMany]);
  });
});

describe('a session', () => {
  it('that ended gets no further message', async () => {
    const id = site.create(projects, { [p.name]: 'Roof' });
    const screen = await (await Screen.open(site, ben)).watch({ [projects]: [id] });
    screen.take();
    site.w.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(ben.id);
    save(projects, id, { [p.name]: 'Attic' });
    await until('the end', () => screen.closed !== null);
    expect([screen.closed, screen.take()]).toEqual([LIVE_CLOSE.sessionEnded, []]);
  });
  it('of a suspended person ends without any change', async () => {
    const admin = await site.member(`Admin${count}`, null);
    grantInstallation(site.w, admin.id, 'users.manage');
    const screen = await Screen.open(site, ben);
    updateUser(site.w.accounts, { actor: { kind: 'user', userId: admin.id, sessionId: newId('session') }, address: null }, ben.id, { suspended: true });
    await until('the end', () => screen.closed === LIVE_CLOSE.sessionEnded);
  });
  it('is not kept alive by an open connection', async () => {
    const screen = await Screen.open(site, ben);
    const lastUse = () => site.w.db.prepare('SELECT last_used_at FROM sessions WHERE user_id = ?').get(ben.id)?.['last_used_at'];
    const before = lastUse();
    site.w.wait(5 * 60 * 60_000);
    await pause(300);
    expect([lastUse(), screen.closed]).toEqual([before, null]);
    await Screen.open(site, ben);
    expect(lastUse()).toBe(before);
    site.w.wait(8 * 60 * 60_000);
    await until('the end', () => screen.closed === LIVE_CLOSE.sessionEnded);
  });
});

it('a role taken away is noticed by the clock, without a change or a call', async () => {
  const screen = await (await Screen.open(site, ben)).watch({ [projects]: [] });
  screen.take();
  rules(site).role(ben.id, 'base', baseId, 'none');
  await until('the message', () => screen.waiting.length > 0);
  await pause(300);
  expect(screen.take()).toEqual([{ type: 'access' }]);
});

it('an error ends only this connection and leaves no ID or value in the log', async () => {
  const id = site.create(projects, { [p.name]: 'Roof' });
  const screen = await (await Screen.open(site, ben)).watch({ [projects]: [id] });
  const look = site.store.lookAtBase.bind(site.store);
  site.store.lookAtBase = () => { throw new Error(`secret words in ${id}`); };
  try {
    save(projects, id, { [p.name]: 'Attic' });
    await until('the end', () => screen.closed === LIVE_CLOSE.serverError);
  } finally { site.store.lookAtBase = look; }
  const [entry, ...more] = site.liveLogs.splice(0);
  expect(more).toEqual([]);
  expect(entry).toContain('live.ts');
  expect(entry).not.toMatch(/secret words|rec[A-Za-z0-9]{14}/);
});

describe('a client', () => {
  it('that sends something wrong is disconnected with a code', async () => {
    const watch = { type: 'watch', baseId, tables: [] };
    const wrong: unknown[] = [
      'x', '{}', '[]', 'null', { ...watch, type: 'ready' }, { ...watch, more: 1 }, { ...watch, baseId: 'appX' }, { ...watch, tables: [{ tableId: projects, records: ['recX'] }] },
      { ...watch, tables: Array.from({ length: LIVE_LIMITS.tables + 1 }, () => ({ tableId: newId('table'), records: [] })) },
      { ...watch, tables: [1, 2].map(() => ({ tableId: projects, records: Array.from({ length: LIVE_LIMITS.records / 2 + 1 }, () => newId('record')) })) },
    ];
    for (const message of wrong) {
      const screen = await Screen.open(site, ben);
      screen.send(message);
      await until(`the end after ${JSON.stringify(message).slice(0, 60)}`, () => screen.closed !== null);
      expect(screen.closed).toBe(LIVE_CLOSE.invalidMessage);
    }
    const binary = await Screen.open(site, ben);
    binary.socket.send(Buffer.from(JSON.stringify(watch)));
    await until('the end', () => binary.closed === LIVE_CLOSE.invalidMessage);
    const long = await Screen.open(site, ben);
    long.send('x'.repeat(LIVE_LIMITS.messageBytes + 1));
    await until('the end', () => long.closed !== null);
    expect(long.closed).toBe(LIVE_CLOSE.tooLarge);
    expect(site.liveLogs).toEqual([]);
  });
  it('that sends too often is disconnected', async () => {
    const screen = await Screen.open(site, ben);
    for (let index = 0; index < 30; index += 1) screen.send({ type: 'watch', baseId, tables: [] });
    await pause(60);
    expect(screen.closed).toBeNull();
    screen.send({ type: 'watch', baseId, tables: [] });
    await until('the end', () => screen.closed === LIVE_CLOSE.tooMany);
  });
  it('that answers no ping is disconnected, one that does stays', async () => {
    const screen = await Screen.open(site, ben);
    const { socket } = await shake(ben.headers);
    const started = performance.now();
    socket?.resume();
    await until('the end', () => socket?.destroyed === true);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(screen.closed).toBeNull();
  });
  it('that reads nothing is cut off, before much is waiting for it', async () => {
    const quick = await site.member(`Cai${count}`, 'editor');
    const id = site.create(tasks, { [t.title]: 'Dig' });
    const reader = await (await Screen.open(site, quick)).watch({ [tasks]: [id] });
    const { socket } = await shake(ben.headers);
    expect(site.live.connections).toBe(2);
    if (!socket) throw new Error('not connected');
    const watch = JSON.stringify({ type: 'watch', baseId, tables: [{ tableId: tasks, records: [id] }] });
    // A frame with a mask of zeros.
    socket.write(Buffer.concat([Buffer.from([0x81, 0x80 | 126, watch.length >> 8, watch.length & 255, 0, 0, 0, 0]), Buffer.from(watch)]));
    socket.pause();
    await pause(30);
    let [sent, isCut] = [0, false];
    for (let step = 0; step < 150 && !isCut; step += 1) {
      save(tasks, id, { [t.notes]: `${step} ${'x'.repeat(99_000)}` });
      sent += 99_000;
      await pause(12);
      isCut = site.live.connections === 1;
    }
    expect(isCut).toBe(true);
    let received = 0;
    socket.on('data', (chunk: Buffer) => { received += chunk.length; });
    socket.resume();
    await until('the end', () => socket.destroyed);
    expect(received).toBeLessThan(sent);
    save(tasks, id, { [t.title]: 'Still told' });
    await until('the last change', () => changedIn(reader.waiting, tasks).at(-1)?.fields[t.title] === 'Still told');
  });
});

describe('a slow client', () => {
  const connect = async (id: Id<'record'>): Promise<FakeSocket> => {
    const socket = FakeSocket.open(site, ben);
    socket.watch({ [projects]: [id] });
    await until('the watch', () => socket.all('watching').length > 0);
    socket.sent.length = 0;
    return socket;
  };
  it('gets nothing until it has read, and then all it missed in one message', async () => {
    const id = site.create(projects, { [p.name]: 'Roof' });
    const [slow, quick] = [await connect(id), await connect(id)];
    slow.bufferedAmount = 100_001;
    for (const name of ['a', 'b']) { save(projects, id, { [p.name]: name }); await until('the quick one', () => quick.sent.some((text) => text.includes(`"${name}"`))); }
    expect(slow.sent).toEqual([]);
    slow.bufferedAmount = 0;
    await until('the slow one', () => slow.sent.length > 0);
    await pause(40);
    expect(slow.all('records').map(({ changed, gone }) => [changed, gone])).toEqual(quick.all('records').slice(-1).map(({ changed, gone }) => [changed, gone]));
    expect(slow.sent).toHaveLength(1);
    expect(slow.isCut).toBe(false);
    for (const socket of [slow, quick]) socket.close();
  });
  it('is cut off after a while, even if it answers pings', async () => {
    const id = site.create(projects, { [p.name]: 'Roof' });
    const slow = await connect(id);
    slow.bufferedAmount = 100_001;
    save(projects, id, { [p.name]: 'Attic' });
    await until('the end', () => slow.isCut);
    expect(slow.sent).toEqual([]);
  });
});

it('everything ends with the server, also for those who do not answer', async () => {
  const own = await contentSite({ live: { closeMs: 100 } });
  const dan = await own.member('Dan', 'editor');
  const id = own.create(projects, { [p.name]: 'Roof' });
  const screen = await (await Screen.open(own, dan)).watch({ [projects]: [id] });
  const { socket } = await shake(dan.headers, undefined, own.port);
  updateRecords(own.store, all, { tableId: projects, records: [{ id, fields: { [p.name]: 'Attic' } }] });
  const started = performance.now();
  await own.close();
  expect(performance.now() - started).toBeLessThan(1500);
  await until('the end', () => screen.closed !== null);
  expect(screen.closed).toBe(LIVE_CLOSE.serverStops);
  socket?.resume();
  await until('the end', () => socket?.destroyed === true);
  updateRecords(own.store, all, { tableId: projects, records: [{ id, fields: { [p.name]: 'Nobody hears' } }] });
  await pause(50);
  expect([own.liveLogs, own.looks.size]).toEqual([[], 1]);
});
