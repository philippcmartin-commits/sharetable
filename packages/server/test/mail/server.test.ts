import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hourly } from '../../src/app/jobs.ts';
import { certificateFor } from './certificate.ts';
import { MINUTE, office } from './office.ts';
import { readHeld } from '../readHeld.ts';

const DAY = 24 * 60 * MINUTE;

describe('the mail server in the settings', () => {
  it('is empty at first; the password never comes back, and lies nowhere as it is', async () => {
    const o = await office();
    expect(await o.must(o.ada, 'GET', '/mail-server')).toEqual({ server: null });
    expect((await o.must(o.ben, 'GET', '/me/notifications')).emailPossible).toBe(false);
    const answer = await o.turnOn();
    const { password, ...rest } = o.server;
    expect(answer).toEqual({ server: { ...rest, allowText: false, appAddress: null, hasPassword: true } });
    expect(await o.must(o.ada, 'GET', '/mail-server')).toEqual(answer);
    expect((await o.must(o.ben, 'GET', '/me/notifications')).emailPossible).toBe(true);
    await o.must(o.ada, 'POST', '/mail-server/test');
    const audit = JSON.stringify(await o.must(o.ada, 'GET', '/audit'));
    expect(audit).toContain('setMailServer');
    const files = await Promise.all(readdirSync(o.folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => readHeld(join(entry.parentPath, entry.name))));
    expect(files.length).toBeGreaterThan(2);
    for (const text of [password, Buffer.from(password).toString('base64')]) expect([audit.includes(text), files.some((file) => file.includes(text))]).toEqual([false, false]);
  });
  it('keeps the password for other changes, and wants it again for another server or user', async () => {
    const o = await office();
    await o.turnOn();
    const { password: _, ...without } = o.server;
    const put = (change: object) => o.ada.send('PUT', '/mail-server', { ...without, ...change });
    expect((await put({ sender: { address: 'new@example.com', name: '' }, allowText: true })).body.server).toMatchObject({ hasPassword: true, allowText: true });
    expect(await o.must(o.ada, 'POST', '/mail-server/test')).toEqual({ sent: true, problem: null, code: null });
    for (const change of [{ host: 'localhost' }, { port: 2525 }, { user: 'other' }, { encryption: 'tls' }]) expect(await put(change)).toMatchObject({ status: 422, code: 'invalidValue', body: { error: { path: ['password'] } } });
    expect((await put({ user: null })).body.server).toMatchObject({ user: null, hasPassword: false });
    expect(await put({}), 'the old one is gone').toMatchObject({ status: 422 });
  });
  it('takes no other host without encryption, no line breaks and no address with a path', async () => {
    const o = await office();
    const wrong = [{ host: 'mail.example.com' }, { encryption: 'startTls', host: 'a b' }, { user: 'a\r\nb' }, { password: 'a\r\nb' }, { sender: { address: 'tables@example.com', name: 'a\nb' } }, { sender: { address: 'x>\r\n@example.com', name: '' } },
      { appAddress: 'javascript:alert(1)' }, { appAddress: 'https://user:pw@example.com' }, { appAddress: 'https://example.com/path' }];
    for (const change of wrong) expect((await o.ada.send('PUT', '/mail-server', { ...o.server, ...change })).status, JSON.stringify(change)).toBe(400);
    expect(await o.must(o.ada, 'GET', '/mail-server')).toEqual({ server: null });
  });
  it('is nobody else\'s business', async () => {
    const o = await office();
    await o.turnOn();
    for (const [method, path, body] of [['GET', '/mail-server'], ['PUT', '/mail-server', o.server], ['DELETE', '/mail-server'], ['POST', '/mail-server/test'], ['GET', '/mail-server/log']] as const) {
      expect(await o.ben.send(method, path, body)).toMatchObject({ status: 403, code: 'notAllowed' });
    }
    expect(o.fake.connections).toBe(0);
  });
  it('when it is removed, mails that wait are given up', async () => {
    const o = await office({ fake: { answers: { MAIL: '451 later' } } });
    await o.turnOn();
    await o.choose({ email: 'atOnce' });
    await o.say(`@[${o.benId}]`);
    o.pass(5 * MINUTE); await o.round();
    expect((await o.log())[0]?.state).toBe('waiting');
    await o.must(o.ada, 'DELETE', '/mail-server');
    await o.turnOn();
    o.pass(DAY / 2); await o.round();
    await o.signIn();
    expect([o.fake.connections, (await o.log())[0]?.state]).toEqual([1, 'skipped']);
  });
});

describe('a test mail', () => {
  it('goes to the own address and into the log', async () => {
    const o = await office({ fake: { certificate: certificateFor('127.0.0.1'), tls: true } });
    await o.turnOn({ encryption: 'tls' });
    // The invented certificate is not known to this server, and nobody can tell it to look away.
    expect(await o.must(o.ada, 'POST', '/mail-server/test')).toEqual({ sent: false, problem: 'certificateRefused', code: null });
    expect(await o.log()).toMatchObject([{ kind: 'test', state: 'failed', problem: 'certificateRefused', to: { name: 'Ada' } }]);
  });
  it('says what is wrong, with the number of the server and none of its words', async () => {
    const o = await office();
    await o.turnOn({ password: 'wrong-Words-17' });
    expect(await o.must(o.ada, 'POST', '/mail-server/test')).toEqual({ sent: false, problem: 'signInRefused', code: 535 });
    await o.turnOn();
    expect(await o.must(o.ada, 'POST', '/mail-server/test')).toEqual({ sent: true, problem: null, code: null });
    expect(o.fake.taken).toMatchObject([{ to: 'ada@example.com', subject: 'Test from Toastable' }]);
  });
  it('only one at a time', async () => {
    const o = await office({ fake: { answers: { MAIL: null } }, start: { smtp: { replyMs: 200 } } });
    await o.turnOn();
    const answers = await Promise.all([o.ada.send('POST', '/mail-server/test'), o.ada.send('POST', '/mail-server/test')]);
    expect(answers.map(({ status, body }) => body.problem ?? status).sort()).toEqual([409, 'tooSlow']);
  });
});

it('the log comes in pages and is cleaned up after 30 days', async () => {
  const o = await office();
  await o.turnOn();
  const add = o.running.parts.store.db.prepare("INSERT INTO mails (id, user_id, kind, state, tries, created_at) VALUES (?, ?, 'daily', 'sent', 1, ?)");
  const ids = Array.from({ length: 130 }, (_, index) => `mai${String(index).padStart(14, '0')}`);
  for (const id of ids) add.run(id, o.benId, new Date(o.clock.ms).toISOString());
  const one = await o.must(o.ada, 'GET', '/mail-server/log');
  const two = await o.must(o.ada, 'GET', `/mail-server/log?before=${one.next}`);
  expect([...one.entries, ...two.entries].map(({ id }: { id: string }) => id)).toEqual(ids.toReversed());
  expect(two.next).toBeNull();
  o.pass(31 * DAY);
  await hourly(o.running.parts, (job, error) => { throw new Error(`${job}: ${String(error)}`); });
  await o.signIn();
  expect(await o.log()).toEqual([]);
});
