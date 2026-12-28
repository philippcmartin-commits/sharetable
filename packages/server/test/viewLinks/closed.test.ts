import { beforeAll, describe, expect, it, vi } from 'vitest';
import { meant } from '../pages/meant.ts';
import { list, source } from '../pages/studio.ts';
import { HIDDEN, shop } from './shop.ts';
import type { Shop } from './shop.ts';

/** Closed is worked out at each request. The page is open in a browser the whole time: what counts is what it gets next. */
let s: Shop;
beforeAll(async () => { s = await shop(); }, 60_000);
const plain = ({ status, body }: { status: number; body: any }) => ({ status, ...body.error, requestId: '' });
const CLOSED = { status: 404, code: 'notFound', message: 'This link is closed, or it needs a password', requestId: '' };
/** Every way in, so that none of them is forgotten when a link closes. */
const everyWay = async (secret: string, pass?: string) => {
  const more = pass === undefined ? {} : { pass };
  return [await s.open(secret, more), await s.look(secret, s.jobsPage, more), await s.records(secret, {}, more), await s.record(secret, s.roof, more),
    await s.post('/view/item', { secret, pageId: s.jobsPage, item: 0, asked: {}, ...more }), await s.post('/view/code', { secret, pageId: s.jobsPage, ...more })].map(plain);
};
const isClosed = async (secret: string, pass?: string) => { for (const answer of await everyWay(secret, pass)) expect(answer).toEqual(CLOSED); };
const isOpen = async (secret: string, pass?: string) => expect((await s.records(secret, {}, pass === undefined ? {} : { pass })).status).toBe(200);
const problemOf = async (id: string) => (await s.links()).find((link: { id: string }) => link.id === id).problem;

describe('a link closes, also for a page that is open', () => {
  it('when it never was, is off, is over or is deleted, always with the same words', async () => {
    const { id, secret } = await s.linkTo([s.jobsPage], { expiresAt: new Date(s.clock.ms + 60_000).toISOString() });
    await isClosed(`${secret.slice(0, -1)}${secret.endsWith('A') ? 'B' : 'A'}`);
    await isOpen(secret);
    await s.update(id, { isOn: false });
    await isClosed(secret);
    await s.update(id, { isOn: true });
    await isOpen(secret);
    s.clock.ms += 60_000;
    await isClosed(secret);
    expect(await problemOf(id)).toBe('Its time is over');
    await s.update(id, { expiresAt: null });
    await isOpen(secret);
    await s.must('ada', 'DELETE', `${s.linksAt}/${id}`);
    await isClosed(secret);
  });
  it('with the switch for the whole installation, which also stops new ones', async () => {
    const { id, secret } = await s.linkTo();
    s.setting('viewLinks', false);
    await isClosed(secret);
    expect(await problemOf(id)).toMatch(/whole installation/);
    expect((await s.make()).code).toBe('notAllowed');
    expect((await s.send('ada', 'POST', `${s.linksAt}/preview`, { pages: [{ pageId: s.jobsPage }] })).code).toBe('notAllowed');
    expect((await s.update(id, { isOn: true })).code).toBe('notAllowed');
    expect((await s.update(id, { isOn: false })).status).toBe(200);
    s.setting('viewLinks', true);
    await isClosed(secret);
  });
  it('when whoever keeps it open loses the right, a right on the table or the account, until somebody takes it over', async () => {
    const cleo = await s.person('cleo', 'owner').then(() => s.people.get('cleo'));
    const made = await s.make([s.jobsPage], {}, 'cleo');
    const { id, secret } = made.body;
    await isOpen(secret);
    const role = (value: string) => s.db.prepare("UPDATE role_grants SET role = ? WHERE principal_id = ? AND scope_level = 'base'").run(value, cleo!);
    role('creator');
    await isClosed(secret);
    expect(await problemOf(id)).toMatch(/may not share/);
    // The right to share alone is not enough: every right that publishing the page needs has to be there too.
    role('viewer');
    await s.must('ada', 'PUT', `${s.inBase}/permissions`, { principal: { type: 'user', id: cleo }, scope: { level: 'interface', id: s.portal }, permission: 'interface.share' });
    await s.must('ada', 'PUT', `${s.inBase}/field-rules`, { principal: { type: 'user', id: cleo }, fieldId: s.total, access: 'hidden' });
    await isClosed(secret);
    await s.dropRules();
    role('owner');
    await isOpen(secret);
    s.db.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(cleo!);
    await isClosed(secret);
    expect((await s.update(id, { isOn: true })).status).toBe(200);
    await isOpen(secret);
    expect((await s.links()).find((link: { id: string }) => link.id === id).keptBy.name).toBe('Ada');
  });
  it('for a page that somebody published anew who may not share it, until it is confirmed', async () => {
    await s.person('dora', 'creator');
    const page = await s.page(list(s.jobs()), 'Changing');
    const { id, secret } = await s.linkTo([page, s.jobsPage]);
    const has = async (field: string) => (await s.records(secret, {}, { pageId: page })).text.includes(field);
    const change = async (who: string, fields: Parameters<typeof source>[1]) => {
      await s.save(page, list(source(s.tasks, fields)), who);
      expect((await s.publish(await s.readDraft(page), who)).status).toBe(200);
    };
    await change('ada', [s.name, s.stage]);
    expect(await has(s.stage)).toBe(true);
    await change('dora', [s.name, s.notes]);
    expect(plain(await s.look(secret, page))).toEqual(CLOSED);
    expect((await s.open(secret)).body.pages.map((one: { id: string }) => one.id)).toEqual([s.jobsPage]);
    expect((await s.links()).find((link: { id: string }) => link.id === id).pages.find((one: { pageId: string }) => one.pageId === page).problem).toMatch(/It has changed/);
    expect((await s.update(id, { pages: await s.seen([page]) })).status).toBe(200);
    expect(await has(s.notes)).toBe(true);
    expect(plain(await s.look(secret, s.jobsPage))).toEqual(CLOSED);
  });
  it('for a page that became a form, also when somebody who may share it published that', async () => {
    const page = await s.page(list(s.jobs()), 'Turning');
    const { id, secret } = await s.linkTo([page]);
    const question = { fieldId: s.name, required: false, help: '', showIf: null, asked: true, linkChoices: null };
    await s.save(page, { type: 'form', tableId: s.tasks, title: 'A form', intro: '', thanks: '', sendLabel: '', again: true, mayPrefill: false, fields: [question] });
    expect((await s.publish(await s.readDraft(page))).status).toBe(200);
    expect([plain(await s.open(secret)), plain(await s.look(secret, page))]).toEqual([CLOSED, CLOSED]);
    expect((await s.links()).find((link: { id: string }) => link.id === id).pages[0].problem).toMatch(/form now/);
  });
  it('while a question through it is being worked on', async () => {
    const { id, secret } = await s.linkTo();
    const { memory } = s.running.parts.store;
    const ready = memory.ready.bind(memory);
    const asked: ((secret: string) => Promise<{ status: number; body: any }>)[] = [(one) => s.look(one), (one) => s.records(one), (one) => s.record(one, s.roof)];
    for (const change of ['is_on = 0', "password_hash = 'another'"]) for (const ask of asked) {
      expect((await ask(secret)).status).toBe(200);
      const waiting = vi.spyOn(memory, 'ready').mockImplementation(async (tableId) => { await ready(tableId); s.db.exec(`UPDATE view_links SET ${change} WHERE id = '${id}'`); });
      try { expect(plain(await ask(secret))).toEqual(CLOSED); expect(waiting).toHaveBeenCalled(); } finally { waiting.mockRestore(); }
      s.db.exec(`UPDATE view_links SET is_on = 1, password_hash = NULL WHERE id = '${id}'`);
    }
  });
  it('with the page or the interface, and comes back only with somebody who may share', async () => {
    const page = await s.page(list(s.jobs()), 'Going');
    /** People with a role see it whole again, too, and that is meant. */
    const back = async (id: string) => { expect((await meant((more) => s.send('dora', 'POST', `${s.inBase}/trash/restore`, { id, ...more }))).status).toBe(200); };
    const [one, both] = [await s.linkTo([page]), await s.linkTo([page, s.jobsPage])];
    const works = async (secret: string) => (await s.look(secret, page)).status === 200;
    await s.must('ada', 'DELETE', `${s.at(page)}/publish`);
    expect([await works(one.secret), await works(both.secret), plain(await s.open(one.secret))]).toEqual([false, false, CLOSED]);
    // Who publishes it again shows it to people with a role. Strangers get it back only when somebody says so.
    await s.publish(await s.readDraft(page));
    expect(await works(one.secret)).toBe(false);
    for (const { id } of [one, both]) await s.update(id, { pages: await s.seen([page]) });
    expect([await works(one.secret), await works(both.secret)]).toEqual([true, true]);
    await s.must('ada', 'DELETE', s.at(page));
    expect(await works(one.secret)).toBe(false);
    await s.must('ada', 'POST', `${s.inBase}/trash/restore`, { id: page });
    expect(await works(one.secret)).toBe(true);
    await s.must('ada', 'DELETE', s.at(page));
    await back(page);
    expect([await works(one.secret), await works(both.secret), (await s.open(both.secret)).status]).toEqual([false, false, 404]);
    const again = await s.linkTo();
    await s.must('ada', 'DELETE', s.inPortal);
    await isClosed(again.secret);
    await back(s.portal);
    await isClosed(again.secret);
  });
});

describe('a password', () => {
  let t: Shop;
  let link: { id: string; secret: string };
  const PASSWORD = 'quiet harbour';
  beforeAll(async () => { t = await shop(); link = await t.linkTo([t.jobsPage], { password: PASSWORD }); }, 60_000);
  it('is needed for everything, and one that is wrong or missing answers like a link that never was', async () => {
    const missing = plain(await t.open('x'.repeat(43), { password: PASSWORD }));
    expect(missing).toEqual(CLOSED);
    expect(plain(await t.open(link.secret, { password: 'something else' }))).toEqual(missing);
    expect(plain(await t.open(link.secret))).toEqual(missing);
    for (const pass of [undefined, '', PASSWORD, `${t.clock.ms + 1000}.${'A'.repeat(43)}`]) expect(plain(await t.records(link.secret, {}, pass === undefined ? {} : { pass }))).toEqual(missing);
  });
  it('gives a pass that is good for this link, for some hours and until there is another password', async () => {
    const { pass } = (await t.open(link.secret, { password: PASSWORD })).body;
    const works = async (secret = link.secret) => (await t.records(secret, {}, { pass })).status === 200;
    expect([await works(), (await t.open(link.secret, { pass })).status]).toEqual([true, 200]);
    const other = await t.linkTo([t.jobsPage], { password: PASSWORD });
    expect(await works(other.secret)).toBe(false);
    t.clock.ms += 12 * 3_600_000 + 1;
    expect(await works()).toBe(false);
    t.clock.ms -= 3_600_000;
    expect(await works()).toBe(true);
    await t.update(link.id, { password: 'another harbour' });
    expect(await works()).toBe(false);
    await t.update(link.id, { password: PASSWORD });
    expect(await works()).toBe(false);
  });
  it('is asked for again after some hours, also of somebody who has the page open the whole time', async () => {
    const open = async (more: object) => (await t.open(link.secret, more)).body?.pass;
    let pass = await open({ password: PASSWORD });
    const first = t.clock.ms;
    for (let hour = 1; hour < 12; hour += 1) {
      t.clock.ms = first + hour * 3_600_000;
      pass = await open({ pass, again: true });
      expect(pass).toBeTruthy();
    }
    t.clock.ms = first + 12 * 3_600_000 + 1;
    expect(await open({ pass, again: true })).toBeUndefined();
    expect(await open({ password: PASSWORD })).toBeTruthy();
    t.clock.ms = first;
  });
  it('is stored as a hash only, like the secret, and stands in no log', async () => {
    await t.open(link.secret, { password: PASSWORD });
    const tables = t.db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map(({ name }) => JSON.stringify(t.db.prepare(`SELECT * FROM "${String(name)}"`).all())).join('\n');
    expect(tables).not.toContain(link.secret);
    expect(tables).not.toContain(PASSWORD);
    expect(tables).toContain('createViewLink');
  });
  it('puts nothing that strangers do into the audit log, so they can neither fill it nor write there', async () => {
    const lines = () => Number(t.db.prepare('SELECT COUNT(*) AS n FROM audit_log').get()?.['n']);
    const before = lines();
    for (const more of [{}, { password: 'guessed' }, { password: PASSWORD }]) await t.open(link.secret, more);
    await t.look(link.secret);
    await t.records('x'.repeat(43));
    expect(lines()).toBe(before);
  });
  it('can be guessed only a few times, and then even the right one has to wait', async () => {
    const tries = [];
    for (let index = 0; index < 8; index += 1) tries.push((await t.open(link.secret, { password: `guess number ${index}` })).code);
    expect(tries.slice(0, 5)).toEqual(Array(5).fill('notFound'));
    expect(tries.at(-1)).toBe('tooManyRequests');
    expect((await t.open(link.secret, { password: PASSWORD })).code).toBe('tooManyRequests');
    // Whoever is inside already stays there, and other links are open.
    t.clock.ms += 3_600_000;
    expect((await t.open(link.secret, { password: PASSWORD })).status).toBe(200);
  });
  it('is not asked where a link has none, and does no harm there', async () => {
    const free = await t.linkTo();
    expect((await t.open(free.secret, { password: 'whatever it is' })).body.pass).toBeNull();
    expect((await t.open(free.secret)).text).not.toContain(HIDDEN);
  });
});
