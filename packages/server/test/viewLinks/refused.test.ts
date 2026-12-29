import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import { helpers } from './board.ts';
import type { Helpers } from './board.ts';
import { HIDDEN } from './shop.ts';
import { meant } from '../pages/meant.ts';

/** What keeps a stranger from changing something: every switch, every end, every right that somebody else loses. */
let s: Helpers;
let link: { id: string; secret: string };
beforeAll(async () => { s = await helpers(); await s.person('dora', 'creator'); }, 60_000);
beforeEach(async () => { link = await s.linkFor(); });
const plain = ({ status, body }: { status: number; body: any }) => ({ status, ...body.error, requestId: '' });
const CLOSED = { status: 404, code: 'notFound', message: 'This link is closed, or it needs a password', requestId: '' };
const LOOK_ONLY = { status: 403, code: 'notAllowed', message: 'With this link you can look, but not change anything', requestId: '' };
/** Every way to change something, so that none of them is forgotten. */
const everyWay = async (secret: string, more: object = {}) => [
  await s.write(secret, s.roof, { [s.name]: 'By a stranger' }, { version: 'x', ...more }), await s.create(secret, { [s.name]: 'By a stranger' }, more), await s.drop(secret, s.roof, more), await s.choices(secret, 'ha', more),
].map(plain);
const allAre = async (answer: object, secret = link.secret, more: object = {}) => {
  const before = [await s.cells(s.roof), s.count()];
  for (const one of await everyWay(secret, more)) expect(one).toMatchObject(answer);
  expect([await s.cells(s.roof), s.count()]).toEqual(before);
};
const works = async (secret = link.secret, more: Record<string, unknown> = {}) => {
  expect((await s.write(secret, s.roof, { [s.name]: 'Roof' }, more)).status).toBe(200);
  expect((await s.choices(secret, 'ha', more)).status).toBe(200);
};
const summary = async (id = link.id) => (await s.links()).find((one: { id: string }) => one.id === id);

describe('nothing can be changed, and always with the same words, when the link', () => {
  it('never was, is off, is over or is deleted', async () => {
    await works();
    await allAre(CLOSED, `${link.secret.slice(0, -1)}${link.secret.endsWith('A') ? 'B' : 'A'}`);
    await s.update(link.id, { isOn: false });
    await allAre(CLOSED);
    await s.update(link.id, { isOn: true, expiresAt: new Date(s.clock.ms + 60_000).toISOString() });
    await works();
    s.clock.ms += 60_000;
    await allAre(CLOSED);
    await s.update(link.id, { expiresAt: null });
    await works();
    await s.must('ada', 'DELETE', `${s.linksAt}/${link.id}`);
    await allAre(CLOSED);
  });
  it('needs a password that is missing, wrong or another one by now', async () => {
    const locked = await s.linkTo([s.boardPage], { mayChange: true, mayDelete: true, password: 'harbour-crane-19' });
    const { pass } = (await s.open(locked.secret, { password: 'harbour-crane-19' })).body;
    await works(locked.secret, { pass });
    await allAre(CLOSED, locked.secret);
    await allAre(CLOSED, locked.secret, { pass: `${pass}x` });
    await allAre(CLOSED, link.secret.replace(/.$/, '_'), { pass });
    await s.update(locked.id, { password: 'harbour-crane-20' });
    await allAre(CLOSED, locked.secret, { pass });
  });
  it('is closed with the switch for all links', async () => {
    s.setting('viewLinks', false);
    await allAre(CLOSED);
    s.setting('viewLinks', true);
  });
  it('was opened by somebody who lost a right that the page needs', async () => {
    await s.person('cleo', 'owner');
    const made = (await s.make([s.boardPage], { mayChange: true, mayDelete: true }, 'cleo')).body;
    await works(made.secret);
    s.db.prepare("UPDATE role_grants SET role = 'viewer' WHERE principal_id = ? AND scope_level = 'base'").run(s.people.get('cleo')!);
    await allAre(CLOSED, made.secret);
  });
});

describe('a link that only shows', () => {
  it('stays what it was: that is every link of before, and every new one without the switch', async () => {
    const { secret } = await s.linkTo([s.boardPage]);
    await allAre(LOOK_ONLY, secret);
    const page = await s.look(secret, s.boardPage);
    expect(page.body.parts[0].table.permissions).toEqual(['record.read']);
    expect(page.body.parts[0].table.fields.every(({ access }: { access: string }) => access === 'readOnly')).toBe(true);
    expect(page.text).not.toContain(HIDDEN);
    expect((await s.record(secret, s.roof, s.onPage)).body).not.toHaveProperty('version');
  });
  it('is what a changing link becomes while the second switch of the installation is off', async () => {
    s.setting('viewLinksMayChange', false);
    await allAre(LOOK_ONLY);
    expect((await s.record(link.secret, s.roof, s.onPage)).status).toBe(200);
    expect((await s.make([s.boardPage], { mayChange: true })).body.error).toMatchObject({ code: 'notAllowed', message: expect.stringMatching(/switched off for the whole installation/) });
    expect((await s.make([s.boardPage])).status).toBe(200);
    s.setting('viewLinksMayChange', true);
    await works();
  });
  it('is what somebody gets who tries a link out before it is made', async () => {
    const { body } = await s.send('ada', 'POST', `${s.linksAt}/preview`, { pages: [{ pageId: s.boardPage }], mayChange: true, mayDelete: true });
    expect(body.tables[0].changes).toEqual({ fields: expect.arrayContaining(['Name', 'Stage', 'Open', 'Site']), create: true, delete: true });
    expect(body.tables[0].changes.fields).toHaveLength(4);
    await allAre(LOOK_ONLY, body.secret);
  });
  it('deletes nothing without the second switch, and creates or deletes nothing that the page doesn’t allow', async () => {
    const { secret } = await s.linkFor({ mayChange: true });
    await works(secret);
    expect((await s.drop(secret, s.roof)).code).toBe('notAllowed');
    const strict = await s.page(s.board({ allowCreate: false, allowDelete: false }), 'Strict');
    const both = await s.linkFor({ mayChange: true, mayDelete: true }, [strict]);
    const at = { pageId: strict };
    await works(both.secret, at);
    expect([(await s.create(both.secret, { [s.name]: 'x' }, at)).code, (await s.drop(both.secret, s.roof, at)).code]).toEqual(['notAllowed', 'notAllowed']);
  });
});

describe('opening a link for changes', () => {
  it('needs the password again, the pages looked at and the right to share; closing needs none of it', async () => {
    const { id, secret } = await s.linkTo([s.boardPage]);
    const at = `${s.linksAt}/${id}`;
    const pages = await s.seen([s.boardPage], 'ada', { mayChange: true });
    s.clock.ms += 60 * 60_000;
    expect((await s.send('ada', 'PATCH', at, { mayChange: true, pages })).code).toBe('passwordNeeded');
    expect((await s.send('ada', 'POST', s.linksAt, { name: 'x', expiresAt: null, pages, mayChange: true })).code).toBe('passwordNeeded');
    expect((await s.update(id, { mayChange: true })).body.error).toMatchObject({ code: 'invalidRequest', message: 'Look at the pages first' });
    // Looked at only for showing them.
    expect((await s.update(id, { mayChange: true, pages: await s.seen([s.boardPage]) })).code).toBe('conflict');
    expect((await s.update(id, { mayDelete: true, pages })).code).toBe('invalidValue');
    expect((await s.update(id, { mayChange: true, pages }, 'dora')).code).toBe('notAllowed');
    expect((await s.make([s.boardPage], { mayDelete: true })).code).toBe('invalidRequest');
    expect((await s.update(id, { mayChange: true, pages })).status).toBe(200);
    await works(secret);
    const { action, details } = s.db.prepare("SELECT action, details FROM audit_log WHERE target_id = ? ORDER BY rowid DESC LIMIT 1").get(id) as { action: string; details: string };
    expect([action, JSON.parse(details)]).toMatchObject([expect.any(String), { mayChange: true }]);
    s.clock.ms += 60 * 60_000;
    expect((await s.send('ada', 'PATCH', at, { mayChange: false })).status).toBe(200);
    await allAre(LOOK_ONLY, secret);
    // It goes on showing the page.
    expect((await s.record(secret, s.roof, s.onPage)).status).toBe(200);
  });
  it('needs every right that publishing needs, also those to change something', async () => {
    const cora = await s.person('cora', 'creator').then(() => s.people.get('cora'));
    await s.must('ada', 'PUT', `${s.inBase}/permissions`, { principal: { type: 'user', id: cora }, scope: { level: 'interface', id: s.portal }, permission: 'interface.share' });
    await s.signIn('cora');
    const { body } = await s.make([s.boardPage], { mayChange: true }, 'cora');
    expect(body.secret).toMatch(/^toastable_view_/);
    await s.must('ada', 'PUT', `${s.inBase}/field-rules`, { principal: { type: 'user', id: cora }, fieldId: s.name, access: 'readOnly' });
    expect((await s.make([s.boardPage], { mayChange: true, despiteRules: true }, 'cora')).code).toBe('notAllowed');
    await allAre(CLOSED, body.secret);
    await s.dropRules();
  });
  it('can’t be done by a token, whatever it may', async () => {
    const { secret } = await s.must('ada', 'POST', '/me/tokens', { name: 'x', canWrite: true, baseIds: [s.base] });
    const answer = await fetch(`${s.running.url}/api/v1${s.linksAt}/${link.id}`, { method: 'PATCH', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: JSON.stringify({ mayChange: false }) });
    expect([answer.status, ((await answer.json()) as { error: { code: string } }).error.code]).toEqual([403, 'notAllowed']);
  });
});

describe('a page that allows more than somebody has said yes to', () => {
  let page: Id<'page'>;
  let mine: { id: string; secret: string };
  const publishAs = async (who: string, config: object) => {
    expect((await s.save(page, config, who)).status).toBe(200);
    expect((await s.publish(await s.readDraft(page, who), who)).status).toBe(200);
  };
  const shown = (id: Id<'field'>) => s.written(id, { editable: false });
  const small = () => s.board({ allowCreate: false, allowDelete: false, fields: [s.written(s.name), shown(s.isOpen), shown(s.stage), { fieldId: s.price, editable: false, shown: false }] });
  beforeEach(async () => {
    page = await s.page(small(), 'Small');
    mine = await s.linkFor({ mayChange: true, mayDelete: true }, [page]);
  });
  const isOpen = async () => (await s.record(mine.secret, s.roof, { pageId: page })).status === 200;
  it('is left out until somebody confirms it who may, for a field, for creating and for deleting', async () => {
    const fields = [s.written(s.name), shown(s.isOpen), s.written(s.stage), { fieldId: s.price, editable: false, shown: false }];
    for (const more of [{ fields }, { allowCreate: true }, { allowDelete: true }]) {
      await publishAs('dora', s.board({ ...sourceOf(small()), ...more }));
      expect([Object.keys(more), await isOpen()]).toEqual([Object.keys(more), false]);
      expect((await summary(mine.id)).pages[0]).toMatchObject({ isLeftOut: true });
      expect((await s.update(mine.id, { pages: await s.seen([page], 'ada', { mayChange: true, mayDelete: true }) })).status).toBe(200);
      expect(await isOpen()).toBe(true);
      await publishAs('ada', small());
      expect(await isOpen()).toBe(true);
    }
  });
  it('stays open for a link that only shows it, because it shows nothing more', async () => {
    const looks = await s.linkTo([page]);
    await publishAs('ada', s.board({ ...sourceOf(small()), allowCreate: true }));
    expect((await s.record(looks.secret, s.roof, { pageId: page })).status).toBe(200);
    expect(await isOpen()).toBe(false);
  });
  const sourceOf = (config: object): Record<string, unknown> => { const { allowCreate, allowDelete, fields } = (config as { source: Record<string, unknown> }).source; return { allowCreate, allowDelete, fields }; };
});

describe('a changing link whose page or interface was in the trash', () => {
  it('takes nothing while it is there, and is off afterwards if somebody without the right brings it back', async () => {
    const page = await s.page(s.board(), 'Kept');
    const mine = await s.linkFor({ mayChange: true, mayDelete: true }, [page]);
    await works(mine.secret, { pageId: page });
    await s.must('dora', 'DELETE', s.at(page));
    await allAre(CLOSED, mine.secret, { pageId: page });
    expect((await meant((more) => s.send('dora', 'POST', `${s.inBase}/trash/restore`, { id: page, ...more }))).status).toBe(200);
    await allAre(CLOSED, mine.secret, { pageId: page });
    expect(await summary(mine.id)).toMatchObject({ isOn: false });
    s.clock.ms += 60 * 60_000;
    expect((await s.send('ada', 'PATCH', `${s.linksAt}/${mine.id}`, { isOn: true })).code).toBe('passwordNeeded');
  });
});

describe('a switch that is turned while somebody writes', () => {
  it('counts for what is written after it: the page is checked in the same step as the writing', async () => {
    const version = await s.versionOf(link.secret, s.roof);
    const { memory } = s.running.parts.store;
    const ready = vi.spyOn(memory, 'ready').mockImplementation(async () => { s.db.prepare('UPDATE view_links SET is_on = 0 WHERE id = ?').run(link.id); });
    try {
      const answers = [await s.write(link.secret, s.roof, { [s.name]: 'Too late' }, { version })];
      s.db.prepare('UPDATE view_links SET is_on = 1 WHERE id = ?').run(link.id);
      answers.push(await s.create(link.secret, { [s.name]: 'Too late' }));
      s.db.prepare('UPDATE view_links SET is_on = 1 WHERE id = ?').run(link.id);
      answers.push(await s.drop(link.secret, s.roof));
      for (const one of answers) expect(plain(one)).toEqual(CLOSED);
    } finally { ready.mockRestore(); }
    expect((await s.cells(s.roof))[s.name]).toBe('Roof');
  });
});

describe('the counters', () => {
  it('stop a link and an address after so many tries in an hour, with a plain sentence', async () => {
    s.setting('linkChangesPerAddress', 3);
    const TOO_MANY = { code: 'tooManyRequests', message: 'Too many changes with this link. Try again later.' };
    s.clock.ms += 2 * 60 * 60_000;
    // What is refused counts too: guessing costs as much as writing.
    for (const id of [s.roof, newId('record'), s.other]) await s.write(link.secret, id, { [s.name]: 'Roof' }, { version: 'x' });
    const refused = await s.create(link.secret, { [s.name]: 'x' });
    expect([refused.status, refused.body.error]).toMatchObject([429, TOO_MANY]);
    // For every link from there.
    const { secret } = await s.linkFor();
    expect((await s.create(secret, { [s.name]: 'x' })).status).toBe(429);
    s.clock.ms += 61 * 60_000;
    await works(link.secret);
    s.setting('linkChangesPerAddress', 200);
    s.setting('linkChangesPerLink', 2);
    s.clock.ms += 2 * 60 * 60_000;
    for (let one = 0; one < 2; one += 1) await works(link.secret);
    expect((await s.drop(link.secret, s.roof)).status).toBe(429);
    await works(secret);
    // Looking goes on.
    expect((await s.record(link.secret, s.roof, s.onPage)).status).toBe(200);
    s.setting('linkChangesPerLink', 1000);
  });
  it('stand beside those of forms, for whoever manages the settings', async () => {
    const settings = await s.must('ada', 'GET', '/settings');
    expect(settings).toMatchObject({ viewLinksMayChange: true, linkChangesPerLink: 1000, linkChangesPerAddress: 200 });
    s.db.exec("DELETE FROM settings WHERE key IN ('viewLinksMayChange', 'linkChangesPerLink', 'linkChangesPerAddress')");
    expect(await s.must('ada', 'GET', '/settings')).toMatchObject({ viewLinksMayChange: false, linkChangesPerLink: 1000, linkChangesPerAddress: 200 });
    expect((await s.send('dora', 'PATCH', '/settings', { viewLinksMayChange: true })).code).toBe('notAllowed');
    s.setting('viewLinksMayChange', true);
  });
});
