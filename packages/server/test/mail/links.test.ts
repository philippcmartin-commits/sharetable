import { describe, expect, it } from 'vitest';
import { RETRY_MINUTES } from '../../src/data/mail/outbox.ts';
import { OTHER_PASSWORD, PASSWORD } from '../accounts/world.ts';
import { APP, linkOffice, secretIn } from './linkOffice.ts';
import { MINUTE, office } from './office.ts';

const HOURS = 60 * MINUTE;
type Office = Awaited<ReturnType<typeof linkOffice>>;
const EVE = 'eve@example.com';
const invite = (o: Pick<Office, 'must' | 'ada'>, more: object = {}) => o.must(o.ada, 'POST', '/users/invites', { email: EVE, byMail: true, ...more });
const accept = (o: Office, secret: string) => o.stranger().send('POST', '/invites/accept', { secret, name: 'Eve', password: PASSWORD });
const listed = async (o: Pick<Office, 'must' | 'ada'>) => (await o.must(o.ada, 'GET', '/users/invites')).invites as { id: string; email: string; mail: { state: string; at: string; problem: string | null } | null }[];

describe('when links are mailed', () => {
  it.each([
    ['no mail server', null, false], ['no address of the app', { appAddress: null }, false], ['an address without encryption', { appAddress: 'http://tables.example.com' }, false],
    ['this computer', { appAddress: 'http://localhost:4310' }, true], ['this computer as a number', { appAddress: 'http://127.0.0.1:4310' }, true], ['https', { appAddress: APP }, true],
  ] as const)('%s', async (_what, server, works) => {
    const o = await office();
    if (server) await o.turnOn(server);
    const offered = async () => [(await o.must(o.ada, 'GET', '/sso')).newPasswordByMail, (await o.must(o.ada, 'GET', '/users/invites')).canMail];
    expect(await offered()).toEqual([works, works]);
    const [asked, invited, reset] = [await o.ben.send('POST', '/password/forgotten', { email: 'ben@example.com' }), await o.ada.send('POST', '/users/invites', { email: EVE, byMail: true }), await o.ada.send('POST', `/users/${o.benId}/reset`, { byMail: true })];
    expect([asked, invited, reset].map(({ status, code }) => code ?? status)).toEqual(works ? [200, 200, 200] : ['conflict', 'conflict', 'conflict']);
    // Refused means that nothing was made, not a link that nobody has seen.
    const { db } = o.running.parts.store;
    expect(db.prepare('SELECT count(*) AS n FROM account_links WHERE used_at IS NULL').get()?.['n']).toBe(works ? 2 : 0);
    db.exec("UPDATE installation SET restored_at = 't', copy_from = 't'");
    expect(await offered(), 'a restored copy that waits').toEqual([false, false]);
  });
  it('without the choice nothing is sent, and the links work as before', async () => {
    const o = await linkOffice();
    const { secret } = await invite(o, { byMail: false });
    await o.must(o.ada, 'POST', `/users/${o.benId}/reset`);
    await o.round();
    expect(o.fake.taken).toEqual([]);
    expect((await listed(o))[0]?.mail).toBeNull();
    expect((await accept(o, secret)).status).toBe(200);
  });
});

describe('an invite by mail', () => {
  it('goes out at once, and the list says when', async () => {
    const o = await linkOffice();
    const { secret } = await invite(o);
    await expect.poll(() => o.fake.taken.length).toBe(1);
    expect(o.last()).toMatchObject({ to: EVE, subject: 'Ada invites you to ShareTable' });
    await o.round();
    expect((await listed(o))[0]?.mail).toMatchObject({ state: 'sent', at: new Date(o.clock.ms).toISOString() });
    expect(await o.log()).toMatchObject([{ kind: 'invite', state: 'sent', to: null }]);
    const mailed = secretIn(o.last(), 'invite');
    expect(mailed, 'the one an admin sees is another').not.toBe(secret);
    for (const one of [mailed, secret]) expect(o.stored()).not.toContain(one);
    expect((await accept(o, mailed)).status).toBe(200);
    expect((await accept(o, secret)).code, 'both are the same invite').toBe('notFound');
  });
  it('says that it opens only on the server itself if that is the entered address', async () => {
    const o = await linkOffice();
    const only = 'It opens only on the computer that ShareTable runs on.';
    await invite(o); await o.round();
    expect(o.last()?.text).not.toContain(only);
    await o.turnOn({ appAddress: 'http://localhost:4310' });
    await invite(o); await o.round();
    expect(o.last()?.text).toMatch(/http:\/\/localhost:4310\/invite#\S+\r\n\r\nIt opens only on the computer/);
  });
  it('is in the language of whoever invites, with a line in each other one', async () => {
    const o = await linkOffice();
    await o.must(o.ada, 'PUT', '/me/language', { language: 'de' });
    await invite(o); await o.round();
    expect(o.last()?.subject).toBe('Ada lädt dich zu ShareTable ein');
    const [own, others] = o.last()?.text.split('--\r\n') ?? [];
    expect(own).toContain('Der Link funktioniert einmal');
    expect(others?.trim().split('\r\n')).toEqual([expect.stringContaining('This email invites you'), expect.stringContaining('Cet e-mail vous invite')]);
  });
  it('names of people and of the installation bring no link and no line of their own', async () => {
    const o = await linkOffice();
    o.running.parts.store.db.prepare('UPDATE users SET name = ? WHERE id = ?').run('Win now\r\nhttps://evil.example/x\u2028\u202Eevil.example', o.adaId);
    o.running.parts.store.db.prepare('UPDATE mail_server SET sender_name = ?').run('Prize\r\nwww.evil.example');
    await invite(o); await o.round();
    const text = `${o.last()?.subject}\n${o.last()?.text}`;
    expect(text).toContain('Win now');
    expect(text).toContain('Prize');
    expect(text).not.toMatch(/evil\.example|\/\/evil|[\u2028\u202e]/);
    expect(text.split(/\r?\n/).filter((line) => /^\s*(www|https?|evil)/.test(line))).toEqual([expect.stringMatching(/^ {2}https:\/\/tables\.example\.com\/join#/)]);
  });
  it('sent again: a new link, and both of the old one stop', async () => {
    const o = await linkOffice();
    const first = await invite(o, { groupIds: [(await o.must(o.ada, 'POST', '/groups', { name: 'Team' })).id] });
    await o.round();
    const [before] = await listed(o);
    const firstMailed = secretIn(o.last(), 'invite');
    const second = await o.must(o.ada, 'POST', `/users/invites/${before?.id}/send`);
    await o.round();
    expect(o.fake.taken).toHaveLength(2);
    const after = await listed(o);
    expect(after).toMatchObject([{ email: EVE, mail: { state: 'sent' } }]);
    expect(after[0]?.id).not.toBe(before?.id);
    for (const old of [first.secret, firstMailed]) expect((await accept(o, old)).code).toBe('notFound');
    expect((await accept(o, secretIn(o.last(), 'invite'))).status).toBe(200);
    expect((await accept(o, second.secret)).code).toBe('notFound');
    const eve = (await o.must(o.ada, 'GET', '/users')).users.find((one: { email: string }) => one.email === EVE);
    expect(eve.groupIds, 'the groups stay').toHaveLength(1);
    expect((await o.ada.send('POST', `/users/invites/${after[0]?.id}/send`)).code, 'used').toBe('notFound');
  });
  it('sending again needs what inviting needs: nobody gives a group that has more than they have', async () => {
    const o = await linkOffice();
    const group = (await o.must(o.ada, 'POST', '/groups', { name: 'Chiefs' })).id;
    await o.must(o.ada, 'PUT', `/bases/${o.baseId}/access`, { principal: { type: 'group', id: group }, scope: { level: 'base', id: o.baseId }, role: 'owner' });
    await invite(o, { groupIds: [group] });
    const cleo = o.stranger();
    o.accounts.data.holders.grantInstallation(await o.person('Cleo'), 'users.manage', 't');
    await o.must(cleo, 'POST', '/session', { email: 'cleo@example.com', password: PASSWORD });
    const [open] = await listed(o);
    expect((await cleo.send('POST', `/users/invites/${open?.id}/send`)).code).toBe('notAllowed');
    expect((await listed(o))[0]?.id, 'the old one is still there').toBe(open?.id);
  });
  it('is not sent any more when it was withdrawn, or whoever made it may not invite', async () => {
    const o = await linkOffice({ fake: { answers: { MAIL: '451 Later' } } });
    await invite(o); await o.round();
    await o.must(o.ada, 'DELETE', `/users/invites/${(await listed(o))[0]?.id}`);
    const [cleo, cleoId] = [o.stranger(), await o.person('Cleo')];
    const right = await o.must(o.ada, 'PUT', '/installation-permissions', { principal: { type: 'user', id: cleoId }, permission: 'users.manage' });
    await o.must(cleo, 'POST', '/session', { email: 'cleo@example.com', password: PASSWORD });
    await o.must(cleo, 'POST', '/users/invites', { email: 'fay@example.com', byMail: true }); await o.round();
    delete o.fake.answers['MAIL'];
    await o.must(o.ada, 'DELETE', `/installation-permissions/${right.id}`);
    o.pass(HOURS); await o.round();
    expect(o.fake.taken).toEqual([]);
    expect(o.running.parts.store.db.prepare("SELECT state FROM mails WHERE kind = 'invite'").all().map(({ state }) => state)).toEqual(['skipped', 'skipped']);
  });
  it('that was refused says so, and its secret opens nothing', async () => {
    const o = await linkOffice({ fake: { answers: { RCPT: '550 Nobody here' } } });
    const { secret } = await invite(o);
    await o.round();
    expect((await listed(o))[0]?.mail).toMatchObject({ state: 'failed', problem: 'recipientRefused' });
    expect(o.running.parts.store.db.prepare('SELECT mail_secret_hash AS hash FROM account_links WHERE used_at IS NULL').get()?.['hash']).toBeNull();
    expect((await accept(o, secret)).status, 'the one of the admin still works').toBe(200);
  });
});

describe('a new password by an admin', () => {
  it('is mailed in the language of the account, counts once, and a mail says that it was changed', async () => {
    const o = await linkOffice();
    await o.must(o.ben, 'PUT', '/me/language', { language: 'fr' });
    const { secret } = await o.must(o.ada, 'POST', `/users/${o.benId}/reset`, { byMail: true });
    await o.round();
    expect(o.last()).toMatchObject({ to: 'ben@example.com', subject: 'Définir un nouveau mot de passe pour ShareTable' });
    expect(o.last()?.text).toContain('Ada');
    expect((await o.setPassword(secretIn(o.last(), 'reset'), OTHER_PASSWORD)).status).toBe(200);
    expect((await o.setPassword(secret, PASSWORD)).code).toBe('notFound');
    await o.round();
    expect(o.last()?.subject).toBe('Votre mot de passe pour ShareTable a été modifié');
  });
  it('each try has a secret of its own, only the one that arrived works, and after three more tries it ends', async () => {
    const o = await linkOffice({ fake: { answers: { end: '451 Later' } } });
    await o.must(o.ada, 'POST', `/users/${o.benId}/reset`, { byMail: true });
    const hash = () => o.running.parts.store.db.prepare("SELECT mail_secret_hash AS hash FROM account_links WHERE kind = 'reset'").get()?.['hash'];
    await o.round();
    expect(hash()).toBeNull();
    o.pass(RETRY_MINUTES[0] * MINUTE);
    delete o.fake.answers['end'];
    await o.round();
    expect(o.fake.taken).toHaveLength(1);
    expect((await o.setPassword(secretIn(o.last(), 'reset'), OTHER_PASSWORD)).status).toBe(200);
    await o.round();
    o.fake.answers['MAIL'] = '451 Later';
    await o.must(o.ada, 'POST', `/users/${o.benId}/reset`, { byMail: true });
    for (const minutes of [0, 1, 5, 15]) { o.pass(minutes * MINUTE); await o.round(); }
    expect((await o.log()).find(({ kind }) => kind === 'newPassword')).toMatchObject({ state: 'failed', tries: 4, nextTryAt: null });
  });
});

it('changing the own password is followed by a mail too, and without a mail server by none', async () => {
  const o = await linkOffice();
  await o.must(o.ben, 'POST', '/session/confirm', { password: PASSWORD });
  await o.must(o.ben, 'PUT', '/me/password', { password: OTHER_PASSWORD });
  await o.round();
  expect(o.fake.taken.map(({ to, subject }) => [to, subject])).toEqual([['ben@example.com', 'Your password for ShareTable was changed']]);
  await o.must(o.ada, 'DELETE', '/mail-server');
  await o.must(o.ben, 'POST', '/session/confirm', { password: OTHER_PASSWORD });
  await o.must(o.ben, 'PUT', '/me/password', { password: PASSWORD });
  await o.turnOn({ appAddress: APP }); await o.round();
  expect(o.fake.taken).toHaveLength(1);
});
it('a forgotten password that could not be mailed for an hour is given up, and its link was taken back', async () => {
  const o = await linkOffice({ fake: { answers: { MAIL: '451 Later' } } });
  await o.forget('ben@example.com');
  expect(o.running.parts.store.db.prepare("SELECT count(*) AS n FROM account_links WHERE kind = 'reset'").get()?.['n']).toBe(0);
  delete o.fake.answers['MAIL'];
  o.pass(HOURS); await o.round();
  expect(o.fake.taken).toEqual([]);
  expect(await o.log()).toMatchObject([{ kind: 'forgotten', state: 'skipped' }]);
});
it('links go before news, and nobody can turn them off', async () => {
  const o = await linkOffice();
  await o.choose({ email: 'atOnce' });
  await o.say(`@[${o.benId}]`);
  o.pass(5 * MINUTE);
  // So the news have waited for longer.
  o.fake.answers['MAIL'] = '451 Later';
  await o.round();
  delete o.fake.answers['MAIL'];
  o.pass(2 * MINUTE);
  await o.must(o.ada, 'POST', `/users/${o.benId}/reset`, { byMail: true });
  await o.round();
  expect(o.fake.taken.map(({ subject }) => subject)).toEqual(['Set a new password for ShareTable', 'Ada mentioned you in a comment']);
  await o.choose({ email: 'off' });
  await o.must(o.ada, 'POST', `/users/${o.benId}/reset`, { byMail: true });
  await o.round();
  expect(o.fake.taken).toHaveLength(3);
});
it('two rounds at once send nothing twice', async () => {
  const o = await linkOffice();
  await invite(o);
  await Promise.all([o.round(), o.round(), o.round()]);
  expect(o.fake.taken).toHaveLength(1);
});
