import { describe, expect, it } from 'vitest';
import { RETRY_MINUTES } from '../../src/data/mail/outbox.ts';
import { nameInMail } from '../../src/mail/wording.ts';
import { startIn } from '../app/client.ts';
import { MINUTE, office } from './office.ts';

const HOUR = 60 * MINUTE;
const ben = (o: { benId: string }) => `@[${o.benId}]`;

describe('at once', () => {
  it('waits five minutes and puts everything about one record into one mail', async () => {
    const o = await office();
    await o.turnOn();
    await o.choose({ email: 'atOnce' });
    await o.say(`${ben(o)} Confidential`);
    o.pass(4 * MINUTE);
    await o.must(o.ada, 'PATCH', o.records, { records: [{ id: o.house, fields: { [o.fields.lead]: o.benId } }] });
    o.pass(MINUTE - 1);
    await o.round();
    expect(o.fake.taken).toEqual([]);
    o.pass(1);
    await o.round();
    await o.round();
    expect(o.fake.taken).toHaveLength(1);
    const [mail] = o.fake.taken;
    expect(mail).toMatchObject({ from: 'tables@example.com', to: 'ben@example.com', subject: '2 notifications about a record' });
    expect(mail?.text.split('\r\n').slice(0, 3)).toEqual(['- Ada mentioned you in a comment', '- Ada assigned a record to you', `  ${o.running.url}/${o.baseId}/${o.tableId}/${o.house}`]);
    expect(await o.log()).toMatchObject([{ state: 'sent', kind: 'atOnce', tries: 1, problem: null, nextTryAt: null, to: { name: 'Ben' } }]);
  });
  it('one mail per record, and what comes later makes a new one', async () => {
    const o = await office();
    await o.turnOn();
    await o.choose({ email: 'atOnce' });
    const garden = await o.record('Garden');
    await o.say(ben(o)); await o.say(ben(o), garden);
    o.pass(5 * MINUTE); await o.round();
    expect(o.fake.taken.map(({ subject }) => subject)).toEqual(['Ada mentioned you in a comment', 'Ada mentioned you in a comment']);
    await o.say(ben(o));
    o.pass(5 * MINUTE); await o.round();
    expect(o.fake.taken).toHaveLength(3);
    expect(o.fake.taken[2]?.text.match(/mentioned/g)).toHaveLength(1);
  });
  it('leaves out what was read, removed or went out of sight by then', async () => {
    const o = await office();
    await o.turnOn();
    await o.choose({ email: 'atOnce' });
    const [read, removed, trash] = [await o.record('A'), await o.record('B'), await o.record('C')];
    await o.say(ben(o), read);
    const comment = await o.say(ben(o), removed);
    await o.say(ben(o), trash); await o.say(ben(o));
    const inbox = await o.must(o.ben, 'GET', '/me/inbox');
    await o.must(o.ben, 'POST', '/me/inbox/read', { recordId: read, upTo: inbox.upTo });
    await o.must(o.ada, 'DELETE', `${o.records}/${removed}/comments/${comment}`);
    await o.must(o.ada, 'POST', `${o.records}/delete`, { ids: [trash] });
    o.pass(5 * MINUTE); await o.round();
    expect(o.fake.taken.map(({ text }) => text.includes(o.house))).toEqual([true]);
    expect((await o.log()).map(({ state }) => state).sort()).toEqual(['sent', 'skipped', 'skipped']);
  });
  it('leaves out what is no longer wanted by then: a muted record or base, and a record the person was taken off again', async () => {
    const o = await office();
    await o.turnOn();
    await o.choose({ email: 'atOnce' });
    const [muted, off] = [await o.record('A'), await o.record('B')];
    const lead = (id: string, to: string | null) => o.must(o.ada, 'PATCH', o.records, { records: [{ id, fields: { [o.fields.lead]: to } }] });
    await o.say(ben(o), muted);
    await lead(off, o.benId); await lead(o.house, o.benId);
    await o.must(o.ben, 'PUT', `${o.records}/${muted}/notifications`, { level: 'off' });
    await lead(off, null);
    o.pass(5 * MINUTE); await o.round();
    expect(o.fake.taken.map(({ text }) => text.includes(o.house))).toEqual([true]);
    expect((await o.log()).map(({ state }) => state).sort()).toEqual(['sent', 'skipped', 'skipped']);
    await o.say(ben(o));
    await o.must(o.ben, 'PUT', `/bases/${o.baseId}/notifications`, { level: 'off' });
    o.pass(5 * MINUTE); await o.round();
    expect(o.fake.taken).toHaveLength(1);
  });
  it('someone who lost access in the meantime gets nothing', async () => {
    const o = await office();
    await o.turnOn();
    await o.choose({ email: 'atOnce' });
    await o.say(ben(o));
    await o.must(o.ada, 'DELETE', `/bases/${o.baseId}/access/${o.grantId}`);
    o.pass(5 * MINUTE); await o.round();
    expect([o.fake.taken, (await o.log()).map(({ state }) => state)]).toEqual([[], ['skipped']]);
  });
  it('is off until an admin enters a server and the person asks for it; nothing from before is sent', async () => {
    const o = await office();
    await o.choose({ email: 'atOnce' });
    await o.say(ben(o));
    o.pass(5 * MINUTE); await o.round();
    await o.turnOn();
    await o.choose({ email: 'off' });
    await o.say(ben(o));
    o.pass(5 * MINUTE); await o.round();
    await o.choose({ email: 'atOnce' });
    o.pass(5 * MINUTE); await o.round();
    expect([o.fake.connections, await o.log()]).toEqual([0, []]);
    await o.say(ben(o));
    o.pass(5 * MINUTE); await o.round();
    expect(o.fake.taken).toHaveLength(1);
  });
});

describe('what a mail says', () => {
  it('has no text, name of a record or value, unless an admin allows the text of comments', async () => {
    const o = await office();
    await o.turnOn({ appAddress: 'https://tables.example.com/' });
    await o.choose({ email: 'atOnce' });
    const write = async () => { await o.say(`${ben(o)} Confidential\nsecond line`); await o.must(o.ada, 'PATCH', o.records, { records: [{ id: o.house, fields: { [o.fields.lead]: o.benId } }] }); o.pass(5 * MINUTE); await o.round(); };
    await write();
    expect(o.fake.taken[0]?.text).not.toMatch(/Confidential|House|Tasks|Work|Lead/);
    expect(o.fake.taken[0]?.text).toContain(`https://tables.example.com/${o.baseId}/${o.tableId}/${o.house}`);
    await o.turnOn({ allowText: true });
    await write();
    expect(o.fake.taken[1]?.text).toContain('- Ada mentioned you in a comment\r\n  > @Ben Confidential\r\n  > second line');
    expect(o.fake.taken[1]?.text).not.toMatch(/House|Tasks|Lead/);
  });
  it('a name with line breaks or a fake header changes nothing but the words', async () => {
    const o = await office();
    await o.turnOn();
    await o.choose({ email: 'atOnce' });
    // The routes don't let such a name in. If one is there anyway, it must do no harm.
    o.running.parts.store.db.prepare("UPDATE users SET name = ? WHERE email = 'ada@example.com'").run('Ada\r\nBcc: eve@example.com\r\n\r\nPay here');
    o.running.parts.store.db.prepare("UPDATE users SET name = ? WHERE email = 'ben@example.com'").run('Ben>\r\nRCPT TO:<eve@example.com>');
    await o.say(ben(o));
    o.pass(5 * MINUTE); await o.round();
    expect(o.fake.commands.filter((line) => line.startsWith('RCPT'))).toEqual(['RCPT TO:<ben@example.com>']);
    const [head = ''] = o.fake.taken[0]?.data.split('\r\n\r\n') ?? [];
    expect(head).not.toMatch(/^Bcc|^RCPT/m);
    expect(o.fake.taken[0]?.subject).toBe('Ada Bcc: eve@ example. com Pay here mentioned you in a comment');
  });
  it('a name is short, and no mail program makes a link of it', async () => {
    const o = await office();
    await o.turnOn({ allowText: true });
    await o.choose({ email: 'atOnce' });
    const name = 'Click https://evil.example/pay or www.evil.example, evil。example, eve@evil.example now';
    o.running.parts.store.db.prepare("UPDATE users SET name = ? WHERE email = 'ada@example.com'").run(name);
    await o.say(`${ben(o)} asks @[${o.adaId}]`);
    o.pass(5 * MINUTE); await o.round();
    const [mail] = o.fake.taken;
    expect(mail?.subject).toBe('Click https: / / evil. example/ pay or www. evil. example, evil。 exa… mentioned you in a comment');
    expect(`${mail?.subject} ${mail?.text.replaceAll(o.running.url, '')}`).not.toMatch(/:\/\/|www\.\S|evil[.。]\S|@evil/);
  });
  it('usual names stay readable', () => {
    expect(['J.R. Lee', 'Dr. Ann-Marie O’Neil', '山田太郎', '👩‍👩‍👧'.repeat(3), 'x'.repeat(60)].map(nameInMail)).toEqual(['J. R. Lee', 'Dr. Ann-Marie O’Neil', '山田太郎', '👩‍👩‍👧'.repeat(3), 'x'.repeat(60)]);
  });
});

describe('daily', () => {
  it('one mail at eight in the time zone of the person, also across a clock change', async () => {
    // Friday noon in Berlin; the clocks go forward in the night to Sunday.
    const o = await office({ at: '2027-03-26T11:00:00.000Z' });
    await o.turnOn();
    await o.choose({ email: 'daily', timeZone: 'Europe/Berlin' });
    await o.say(ben(o)); await o.say(ben(o), await o.record('Garden'));
    const until = async (time: string) => { o.clock.ms = Date.parse(time); await o.round(); return o.fake.taken.length; };
    expect(await until('2027-03-27T06:59:59.999Z')).toBe(0);
    expect(await until('2027-03-27T07:00:00.000Z')).toBe(1);
    expect(o.fake.taken[0]).toMatchObject({ subject: '2 notifications in ShareTable' });
    expect(o.fake.taken[0]?.text.match(/\/rec/g)).toHaveLength(2);
    await o.signIn(); await o.say(ben(o));
    expect(await until('2027-03-28T05:59:59.999Z')).toBe(1);
    expect(await until('2027-03-28T06:00:00.000Z')).toBe(2);
    // Nothing new: no mail.
    expect(await until('2027-03-29T06:00:00.000Z')).toBe(2);
    expect(o.running.parts.store.db.prepare('SELECT next_daily_at FROM mail_choices').get()).toEqual({ next_daily_at: '2027-03-30T06:00:00.000Z' });
  });
  it('without a time zone of the person, that of the server counts; after days off it is one mail', async () => {
    const o = await office({ start: { serverZone: 'Asia/Tokyo' } });
    await o.turnOn();
    await o.choose({ email: 'daily' });
    await o.say(ben(o));
    o.clock.ms = Date.parse('2026-12-25T22:59:00.000Z'); await o.round();
    expect(o.fake.taken).toEqual([]);
    o.clock.ms = Date.parse('2026-12-29T01:00:00.000Z'); await o.round(); await o.round();
    expect(o.fake.taken).toHaveLength(1);
  });
});

describe('a mail server that refuses or hangs', () => {
  it('is asked again with growing pauses, and at the end no more', async () => {
    const o = await office({ fake: { answers: { MAIL: '451 later' } } });
    await o.turnOn();
    await o.choose({ email: 'atOnce' });
    await o.say(ben(o));
    o.pass(5 * MINUTE); await o.round();
    const tries = () => o.fake.connections;
    for (const [index, pause] of RETRY_MINUTES.entries()) {
      expect(tries()).toBe(index + 1);
      o.pass(pause * MINUTE - 1); await o.round();
      expect(tries(), `before pause ${index} is over`).toBe(index + 1);
      o.pass(1); await o.round();
    }
    o.pass(48 * HOUR); await o.round();
    expect(tries()).toBe(RETRY_MINUTES.length + 1);
    await o.signIn();
    expect(await o.log()).toMatchObject([{ state: 'failed', tries: 7, problem: 'senderRefused', code: 451, nextTryAt: null }]);
    expect(JSON.stringify(await o.log())).not.toMatch(/later|example\.com|Confidential/);
  });
  it('goes out once it works again; an address that does not exist is given up at once and holds up nobody', async () => {
    const o = await office({ fake: { answers: { RCPT: '550 unknown' } } });
    await o.turnOn();
    await o.choose({ email: 'atOnce' });
    await o.say(ben(o));
    o.pass(5 * MINUTE); await o.round();
    expect(await o.log()).toMatchObject([{ state: 'failed', tries: 1, problem: 'recipientRefused', code: 550 }]);
    o.fake.answers['RCPT'] = '450 busy';
    await o.say(ben(o));
    o.pass(5 * MINUTE); await o.round();
    delete o.fake.answers['RCPT'];
    o.pass(MINUTE); await o.round();
    expect(o.fake.taken).toHaveLength(1);
    expect(await o.log()).toMatchObject([{ state: 'sent', tries: 2 }, { state: 'failed' }]);
  });
  it('that hangs holds up no request and no transaction', async () => {
    const o = await office({ fake: { answers: { DATA: null } }, start: { smtp: { replyMs: 1500 } } });
    await o.turnOn();
    await o.choose({ email: 'atOnce' });
    await o.say(ben(o));
    o.pass(5 * MINUTE);
    let over = false;
    const round = o.round().then(() => { over = true; });
    await expect.poll(() => o.fake.commands.at(-1)).toBe('DATA');
    expect(o.running.parts.store.db.isTransaction).toBe(false);
    const start = performance.now();
    await o.say('meanwhile'); await o.record('Meanwhile'); await o.must(o.ben, 'GET', '/me/inbox');
    expect(performance.now() - start).toBeLessThan(1000);
    expect(over).toBe(false);
    await round;
    expect(await o.log()).toMatchObject([{ state: 'waiting', tries: 1, problem: 'tooSlow' }]);
  });
  it('that got everything and never answers is not asked again: one mail is better than seven', async () => {
    const o = await office({ fake: { answers: { end: null } }, start: { smtp: { takenMs: 50 } } });
    await o.turnOn();
    await o.choose({ email: 'atOnce' });
    await o.say(ben(o));
    o.pass(5 * MINUTE); await o.round();
    o.pass(48 * HOUR); await o.round();
    await o.signIn();
    expect([o.fake.connections, await o.log()]).toMatchObject([1, [{ state: 'unknown', tries: 1, problem: 'unconfirmed', code: null, nextTryAt: null }]]);
    expect(await o.must(o.ada, 'POST', '/mail-server/test')).toEqual({ sent: false, problem: 'unconfirmed', code: null });
    expect((await o.log())[0]).toMatchObject({ kind: 'test', state: 'unknown' });
  });
  it('a stop while it looks at the whole mail is written down, so the mail does not go out twice', async () => {
    const o = await office({ fake: { answers: { end: null } } });
    await o.turnOn();
    await o.choose({ email: 'atOnce' });
    await o.say(ben(o));
    o.pass(5 * MINUTE);
    const round = o.round();
    await expect.poll(() => o.fake.commands.at(-1)).toBe('DATA');
    // Until the text is there too.
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    await Promise.all([round, o.running.stop()]);
    const again = await startIn(o.folder, o.options);
    await again.parts.post.round();
    expect(o.fake.connections).toBe(1);
    expect(again.parts.store.db.prepare('SELECT state FROM mails').all()).toEqual([{ state: 'unknown' }]);
  });
  it('a stop does not wait for it, and the mail goes out after the next start', async () => {
    const o = await office({ fake: { answers: { MAIL: null } } });
    await o.turnOn();
    await o.choose({ email: 'atOnce' });
    await o.say(ben(o));
    o.pass(5 * MINUTE);
    const round = o.round();
    await expect.poll(() => o.fake.commands.some((line) => line.startsWith('MAIL'))).toBe(true);
    const start = performance.now();
    await Promise.all([round, o.running.stop()]);
    expect(performance.now() - start).toBeLessThan(3000);
    delete o.fake.answers['MAIL'];
    const again = await startIn(o.folder, o.options);
    await again.parts.post.round();
    expect(o.fake.taken).toHaveLength(1);
    expect(again.parts.store.db.prepare('SELECT state, tries FROM mails').all()).toEqual([{ state: 'sent', tries: 1 }]);
  });
});
