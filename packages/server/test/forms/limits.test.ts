import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { countOne, currentSettings, needRoom, placeOf } from '../../src/accounts/index.ts';
import { hourly } from '../../src/app/jobs.ts';
import { LinkUploads } from '../../src/data/forms/index.ts';
import { ask, fileForm, house, when } from './house.ts';
import type { House, Kind } from './house.ts';

/** What keeps robots and floods away from forms by link. */
let h: House;
const HOUR = 60 * 60_000;
beforeAll(async () => { h = await house(); }, 60_000);
// The clock moves by days, and sessions end.
beforeEach(() => h.signIn('ada'));
afterEach(() => { h.db.exec("DELETE FROM settings WHERE key LIKE 'form%'"); h.setting('formAnswersPerAddress', 100_000); h.clock.ms += HOUR; });
const linkTo = async (kind: Kind = 'view') => h.publish(await h.form(kind, [ask(h.name, { required: true }), ask(h.files), ask(h.project, { linkChoices: when(h.title, 'isNotEmpty') })]));

describe('a robot', () => {
  it.each([['fills in the trap', 20_000, 'http://buy.example'], ['is too quick', 2900, '']])('that %s gets the answers of everybody else, and nothing is saved', async (_, waits, trap) => {
    const { id, secret } = await linkTo();
    const send = async (values: object, key: string = randomUUID()) => {
      const { startedAt } = (await h.open(secret)).body;
      h.clock.ms += waits;
      return h.post('/forms/send', { secret, startedAt, key, trap, values });
    };
    const [before, key] = [h.cells().length, randomUUID()];
    const reply = await send({ [h.name]: 'Buy this' }, key);
    expect([reply.status, reply.body]).toEqual([200, { recordId: null }]);
    expect((await send({ [h.name]: 'Buy this' }, key)).status).toBe(200);
    expect((await send({})).body.error).toMatchObject({ code: 'invalidValue', path: ['values', h.name] });
    expect(h.cells()).toHaveLength(before);
    expect(h.db.prepare('SELECT answers FROM form_links WHERE id = ?').get(id)).toEqual({ answers: 0 });
    expect(h.db.prepare('SELECT count(*) AS n FROM idempotency_keys WHERE owner_id = ?').get(id)).toEqual({ n: 0 });
    // A person who comes later with the same key is not mistaken for it.
    expect((await h.fill(secret, { [h.name]: 'Buy this' }, { key })).status).toBe(200);
    expect(h.cells()).toHaveLength(before + 1);
  });
  it('is only as quick as the setting says', async () => {
    const { secret } = await linkTo();
    const before = h.cells().length;
    h.setting('formSeconds', 0);
    const { startedAt } = (await h.open(secret)).body;
    await h.post('/forms/send', { secret, startedAt, key: randomUUID(), values: { [h.name]: 'At once' } });
    expect(h.cells()).toHaveLength(before + 1);
  });
  it('finds the same limit as everybody else', async () => {
    h.setting('formAnswersPerAddress', 2);
    const { secret } = await linkTo();
    const sent = async (trap: string) => (await h.fill(secret, { [h.name]: 'x' }, { trap })).status;
    expect([await sent('x'), await sent('x'), await sent('x')]).toEqual([200, 200, 429]);
  });
});

describe('answers', () => {
  it('have a limit by address and one by link, each for an hour', async () => {
    const [one, two] = [await linkTo(), await linkTo('page')];
    h.setting('formAnswersPerLink', 2);
    const sent = async (secret: string) => (await h.fill(secret, { [h.name]: 'x' })).status;
    expect([await sent(one.secret), await sent(one.secret), await sent(one.secret), await sent(two.secret)]).toEqual([200, 200, 429, 200]);
    h.setting('formAnswersPerAddress', 1);
    // Another link, and a number that people without the limit reached before.
    const reply = await h.fill(two.secret, { [h.name]: 'x' });
    expect([reply.code, reply.body.error.retryAfter]).toEqual(['tooManyRequests', expect.any(Number)]);
    h.clock.ms += HOUR;
    expect(await sent(one.secret)).toBe(200);
  });
  it('that were refused, or sent twice, count nothing', async () => {
    const { secret } = await linkTo();
    h.setting('formAnswersPerAddress', 1);
    h.clock.ms += HOUR;
    for (let time = 0; time < 3; time += 1) expect((await h.fill(secret, {})).code).toBe('invalidValue');
    const key = randomUUID();
    for (let time = 0; time < 3; time += 1) expect((await h.fill(secret, { [h.name]: 'x' }, { key })).status).toBe(200);
    expect((await h.fill(secret, { [h.name]: 'x' })).code).toBe('tooManyRequests');
  });
  it('of one IPv6 network count together', () => {
    expect(placeOf('2001:db8:1:2:3:4:5:6')).toBe(placeOf('2001:db8:1:2::9'));
    expect(placeOf('2001:db8:1:3::9')).not.toBe(placeOf('2001:db8:1:2::9'));
    expect(placeOf('::ffff:192.0.2.1')).toBe(placeOf('192.0.2.1'));
  });
  it('are counted again when the clock was set back, and old counters go', async () => {
    const { accounts } = h.running.parts;
    const counters = [{ what: 'formAnswersPerLink', of: newId('formLink') }] as const;
    const settings = { ...currentSettings(accounts), formAnswersPerLink: 1 };
    countOne(accounts, counters);
    expect(() => { needRoom(accounts, settings, counters); }).toThrow('Too much at once');
    h.clock.ms -= HOUR;
    expect(() => { needRoom(accounts, settings, counters); }).not.toThrow();
    h.clock.ms += 26 * HOUR;
    await hourly(h.running.parts, (job, error) => { throw new Error(job, { cause: error }); });
    expect(h.db.prepare("SELECT count(*) AS n FROM rate_limits WHERE bucket LIKE 'form%'").get()).toEqual({ n: 0 });
  });
});

it('searching has a limit of its own', async () => {
  const { secret } = await linkTo();
  h.setting('formSearchesPerAddress', 10);
  for (let time = 0; time < 10; time += 1) expect((await h.search(secret, h.project, 'ab')).status).toBe(200);
  expect((await h.search(secret, h.project, 'ab')).code).toBe('tooManyRequests');
  expect((await h.fill(secret, { [h.name]: 'x' })).status).toBe(200);
});

describe('uploads at the same time', () => {
  const limits = { fileBytes: 40, bytesPerDay: 100 };
  const run = (uploads: LinkUploads, address: string, work: (most: number) => Promise<number>) => uploads.run(h.db, address, { ...limits, nowMs: h.clock.ms + 48 * HOUR }, work);
  it('are three for one address', async () => {
    const uploads = new LinkUploads();
    const { promise, resolve } = Promise.withResolvers<number>();
    const three = [1, 2, 3].map(() => uploads.run(h.db, 'a', { fileBytes: 1, bytesPerDay: 100, nowMs: h.clock.ms + 48 * HOUR }, () => promise));
    await expect(run(uploads, 'a', () => promise)).rejects.toThrow('at the same time');
    await expect(run(uploads, 'b', async (most) => most)).resolves.toBe(40);
    resolve(1);
    await Promise.all(three);
    await expect(run(uploads, 'a', async (most) => most)).resolves.toBe(40);
  });
  it('count with what they may still take, also when one breaks off', async () => {
    const uploads = new LinkUploads();
    const { promise, reject } = Promise.withResolvers<number>();
    const got: number[] = [];
    const open = ['a', 'b', 'c'].map((address) => run(uploads, address, (most) => { got.push(most); return promise; }));
    expect(got).toEqual([40, 40, 20]);
    await expect(run(uploads, 'd', () => promise)).rejects.toThrow('No more files');
    reject(new Error('broken off'));
    expect((await Promise.allSettled(open)).map((one) => one.status)).toEqual(['rejected', 'rejected', 'rejected']);
    await expect(run(uploads, 'd', async (most) => most)).resolves.toBe(40);
  });
});
it('a closed link answers so before any limit is looked at', async () => {
  const { id, secret } = await linkTo();
  h.setting('formFilesPerAddress', 1);
  await h.upload(secret, h.files);
  expect((await h.upload(secret, h.files)).code).toBe('tooManyRequests');
  h.db.prepare('UPDATE form_links SET is_on = 0 WHERE id = ?').run(id);
  for (const one of [secret, 'nothing']) expect((await h.upload(one, h.files)).code).toBe('notFound');
});

describe.each<Kind>(['view', 'page'])('files by a link to a %s', (kind) => {
  it('wait for this link and this field', async () => {
    const form = await h.form(kind, [ask(h.name), ask(h.files)]);
    const [one, two] = [await h.publish(form), await h.publish(form)];
    const file = (await h.upload(one.secret, h.files)).body;
    expect(file).toEqual({ id: expect.stringMatching(/^att/), filename: 'note.txt', size: 5 });
    const own = (await h.upload(two.secret, h.files)).body.id;
    const ofAda = (await h.must('ada', 'POST', `${h.table}/records/${await h.add(h.tasks, {})}/fields/${h.files}/attachments`, fileForm('hello'))).id;
    for (const id of [own, ofAda, newId('attachment')]) expect((await h.fill(one.secret, { [h.files]: [id] })).body.error).toEqual({ code: 'notFound', message: 'This file does not exist', path: ['values', h.files] });
    expect((await h.fill(one.secret, { [h.files]: [file.id] })).status).toBe(200);
    expect(h.cells().at(-1)).toMatchObject({ [h.files]: [file.id] });
    expect((await h.fill(one.secret, { [h.files]: [file.id] })).code).toBe('notFound');
    // Another field, and one that nobody asks about.
    const [other, none] = [await h.upload(one.secret, h.notes), await h.upload(one.secret, newId('field'))];
    expect([other.code, other.body]).toEqual(['notFound', none.body]);
  });
  it('have limits for size, number, address and day', async () => {
    const { secret } = await h.publish(await h.form(kind, [ask(h.name), ask(h.files)]));
    const big = new Uint8Array(1_000_000);
    h.setting('formFileMaxMb', 1);
    expect((await h.open(secret)).body.files).toEqual({ mostBytes: 1_000_000, most: 10 });
    expect((await h.upload(secret, h.files, new Uint8Array(1_000_001))).code).toBe('tooLarge');
    h.setting('formFilesPerAnswer', 1);
    const ids = [(await h.upload(secret, h.files)).body.id, (await h.upload(secret, h.files)).body.id];
    expect((await h.fill(secret, { [h.files]: ids })).body.error).toMatchObject({ code: 'invalidValue', path: ['values', h.files] });
    expect((await h.fill(secret, { [h.files]: ids.slice(1) })).status).toBe(200);

    // All links together, and also what was sent.
    h.clock.ms += 25 * HOUR;
    h.setting('formFilesMbPerDay', 2);
    expect((await h.upload(secret, h.files, big)).status).toBe(200);
    expect((await h.upload(secret, h.files, big)).status).toBe(200);
    expect((await h.upload(secret, h.files)).code).toBe('tooLarge');
    h.clock.ms += 25 * HOUR;
    expect((await h.upload(secret, h.files)).status).toBe(200);
    h.clock.ms += HOUR;
    h.setting('formFilesPerAddress', 2);
    expect([await h.upload(secret, h.files), await h.upload(secret, h.files), await h.upload(secret, h.files)].map((reply) => reply.status)).toEqual([200, 200, 429]);
  });
  it('that nobody sent go after a day', async () => {
    const { secret } = await h.publish(await h.form(kind, [ask(h.name), ask(h.files)]));
    const [kept, left] = [(await h.upload(secret, h.files)).body.id, (await h.upload(secret, h.files)).body.id];
    await h.fill(secret, { [h.files]: [kept] });
    const rows = () => [kept, left].map((id) => h.db.prepare('SELECT 1 FROM attachments WHERE id = ?').get(id) !== undefined);
    const clean = () => hourly(h.running.parts, (job, error) => { throw new Error(job, { cause: error }); });
    h.clock.ms += 23 * HOUR;
    await clean();
    expect(rows()).toEqual([true, true]);
    h.clock.ms += 2 * HOUR;
    await clean();
    expect(rows()).toEqual([true, false]);
  });
});
