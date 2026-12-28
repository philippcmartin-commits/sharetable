import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { meant } from '../pages/meant.ts';
import { list, source, when } from '../pages/studio.ts';
import { HIDDEN, shop } from './shop.ts';
import type { Shop } from './shop.ts';

/** Dora builds tables and pages and may not share. Nothing that she does shows strangers more than somebody with that right has said yes to. */
let s: Shop;
let page: Id<'page'>;
let link: { id: string; secret: string };
let label: Id<'field'>;
let plain: Id<'field'>;
beforeAll(async () => {
  s = await shop();
  await s.person('dora', 'creator');
}, 60_000);
/** A page with a formula, a text and a lookup over a link, open by link and approved by Ada. */
let round = 0;
beforeEach(async () => {
  round += 1;
  const add = (name: string, type: string, options: object = {}) => s.field(s.tasks, `${name} ${round}`, type, options);
  label = await add('Label', 'formula', { formula: `{${s.name}} & "!"` });
  plain = await add('Plain', 'text');
  page = await s.page(list(source(s.tasks, [s.name, label, plain])), `Page ${round}`);
  link = await s.linkTo([page]);
});
const field = (id: string, changes: object, who = 'dora', table: string = s.tasks) => s.send(who, 'PATCH', `${s.inBase}/tables/${table}/fields/${id}`, { acceptLoss: true, field: changes });
const text = async (at = page, secret = link.secret) => (await s.records(secret, {}, { pageId: at })).text;
const isOpen = async (at = page, secret = link.secret) => (await s.records(secret, {}, { pageId: at })).status === 200;
const summary = async (id = link.id) => (await s.links()).find((one: { id: string }) => one.id === id);
/** People with a role on the interface see its tables whole, and that is meant here. */
const restore = async (id: string, who: string) => { expect((await meant((more) => s.send(who, 'POST', `${s.inBase}/trash/restore`, { id, ...more }))).status).toBe(200); };

describe('a field behind a page', () => {
  it('shows nothing else to strangers when somebody changes it who may not share, until that is confirmed', async () => {
    for (const change of [{ type: 'formula', options: { formula: `{${s.notes}}` } }, { type: 'formula', options: { formula: `{${s.name}} & "!"` } }]) {
      expect((await field(label, change)).status).toBe(200);
      // Also not when the old formula is back: nobody has looked at it in between.
      expect(await isOpen()).toBe(false);
      expect((await text())).not.toContain(HIDDEN);
    }
    expect((await summary()).pages[0]).toMatchObject({ isLeftOut: true, problem: expect.stringMatching(/It has changed/) });
    expect((await s.update(link.id, { pages: await s.seen([page]) })).status).toBe(200);
    expect(await isOpen()).toBe(true);
  });
  it('that people filled in stays closed as a formula, and so does one that is changed two steps away', async () => {
    expect((await field(plain, { type: 'formula', options: { formula: `{${s.notes}}` } })).status).toBe(200);
    expect(await isOpen()).toBe(false);
    const far = await s.field(s.clients, `Far ${round}`, 'formula', { formula: `{${s.client}}` });
    const near = await s.field(s.tasks, `Near ${round}`, 'lookup', { linkFieldId: s.owner, targetFieldId: far, filter: null });
    const joined = await s.field(s.tasks, `Joined ${round}`, 'formula', { formula: `{${near}} & ""` });
    const other = await s.page(list(source(s.tasks, [joined, { fieldId: s.owner, shown: false }], { filter: when(s.owner, 'hasAnyOf', [s.harbour]) })), 'Far');
    const { secret } = await s.linkTo([other]);
    expect(await text(other, secret)).toContain('Harbour');
    expect((await field(far, { type: 'formula', options: { formula: `{${s.budget}} & ""` } }, 'dora', s.clients)).status).toBe(200);
    expect(await isOpen(other, secret)).toBe(false);
  });
  it('goes on being shown when somebody who may share it changes it, but only where it was open', async () => {
    expect((await field(label, { type: 'formula', options: { formula: `{${s.name}} & "?"` } }, 'ada')).status).toBe(200);
    expect(await text()).toContain('Roof?');
    await field(label, { type: 'formula', options: { formula: `{${s.notes}}` } });
    await field(label, { type: 'formula', options: { formula: `{${s.notes}} & "?"` } }, 'ada');
    expect(await isOpen()).toBe(false);
  });
  it('keeps the page open for a new name, new choices and new values, and for a field that is not on it', async () => {
    expect((await field(plain, { name: `Another name ${round}` })).status).toBe(200);
    expect((await field(s.price, { type: 'number', options: { precision: 2 } })).status).toBe(200);
    expect((await field(s.total, { type: 'formula', options: { formula: `{${s.price}} * 3` } })).status).toBe(200);
    await s.change(s.roof, { [plain]: 'written later' }, 'dora');
    expect(await text()).toContain('written later');
  });
  it('that names the linked records counts too, and so does where the link leads', async () => {
    const named = await s.page(list(source(s.tasks, [s.owner], { filter: when(s.owner, 'hasAnyOf', [s.harbour]) })), 'Names');
    const { secret } = await s.linkTo([named]);
    expect(await text(named, secret)).toContain('Harbour');
    expect((await s.send('dora', 'PATCH', `${s.inBase}/tables/${s.clients}`, { primaryFieldId: s.budget })).status).toBe(200);
    expect([await isOpen(named, secret), (await text(named, secret)).includes('7770777')]).toEqual([false, false]);
    // The field itself can be worked out from others, too.
    const both = await s.field(s.clients, `Name ${round}`, 'formula', { formula: `{${s.client}} & "!"` });
    await s.must('ada', 'PATCH', `${s.inBase}/tables/${s.clients}`, { primaryFieldId: both });
    expect((await s.update((await s.links()).find(({ pages }: { pages: { pageId: string }[] }) => pages[0]?.pageId === named).id, { pages: await s.seen([named]) })).status).toBe(200);
    expect(await text(named, secret)).toContain('Harbour!');
    expect((await field(both, { type: 'formula', options: { formula: `{${s.budget}} & "!"` } }, 'dora', s.clients)).status).toBe(200);
    expect(await isOpen(named, secret)).toBe(false);
    await s.must('ada', 'PATCH', `${s.inBase}/tables/${s.clients}`, { primaryFieldId: s.client });
  });
  it('by which the page filters lets no other records in', async () => {
    const isOurs = await s.field(s.tasks, `Ours ${round}`, 'formula', { formula: `IF({${s.name}} = "Roof", "yes", "no")` });
    const some = await s.page(list(source(s.tasks, [s.name, { fieldId: isOurs, shown: false }], { filter: when(isOurs, 'is', 'yes') })), 'Some');
    const { secret } = await s.linkTo([some]);
    expect(await text(some, secret)).toContain('Roof');
    expect((await field(isOurs, { type: 'formula', options: { formula: '"yes"' } })).status).toBe(200);
    expect(await text(some, secret)).not.toContain(HIDDEN);
    expect(await isOpen(some, secret)).toBe(false);
  });
  it('says before it is changed what that means for links', async () => {
    const ask = async (who: string) => (await s.must(who, 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${label}`, { dryRun: true, field: { type: 'formula', options: { formula: `{${s.notes}}` } } })).warnings.join('\n');
    expect(await ask('dora')).toMatch(new RegExp(`“Page ${round}”.*left out`));
    expect(await ask('ada')).toMatch(new RegExp(`Everybody with a link to the page “Page ${round}”`));
    expect(await isOpen()).toBe(true);
  });
});

describe('a rule for everyone', () => {
  it('that goes shows strangers nothing when whoever takes it away may not share', async () => {
    const manager = (await s.must('ada', 'POST', '/roles', { name: `Keeper ${round}`, rank: 45, permissions: ['record.read', 'access.manage'] })).id;
    await s.person(`keeper${round}`, manager);
    const everyone = { principal: { type: 'everyone' }, fieldId: label, access: 'hidden' };
    const { id } = await s.must('ada', 'PUT', `${s.inBase}/field-rules`, everyone);
    expect([await isOpen(), (await text()).includes('Roof!')]).toEqual([true, false]);
    await s.confirm(`keeper${round}`);
    await s.must(`keeper${round}`, 'DELETE', `${s.inBase}/rules/${id}`);
    expect(await isOpen()).toBe(false);
  });
  it('for certain people that comes later shows at the link that it does not count there', async () => {
    expect((await summary()).hasOtherRules).toBe(false);
    await s.recordRule('guest', s.tasks, when(s.name, 'is', 'Roof'));
    expect((await summary()).hasOtherRules).toBe(true);
    await s.dropRules();
  });
});

describe('what comes back', () => {
  it('from publishing, from the trash or with the table is closed when somebody brings it back who may not share', async () => {
    const pageAt = s.at(page);
    await s.must('ada', 'DELETE', `${pageAt}/publish`);
    expect((await s.publish(await s.readDraft(page), 'dora')).status).toBe(200);
    expect(await isOpen()).toBe(false);
    for (const [remove, id] of [[`${s.inBase}/tables/${s.tasks}/fields/${label}`, label], [`${s.inBase}/tables/${s.tasks}`, s.tasks], [pageAt, page], [s.inPortal, s.portal]] as const) {
      for (const [who, stays] of [['dora', false], ['ada', true]] as const) {
        const changed = await s.update(link.id, { isOn: true, pages: await s.seen([page]) });
        expect([remove, changed.status, await isOpen()]).toEqual([remove, 200, true]);
        await s.must('ada', 'DELETE', remove);
        await restore(id, who);
        expect([remove, who, await isOpen()]).toEqual([remove, who, stays]);
      }
    }
  });
  it('as a base or a workspace, too', async () => {
    const t = await shop();
    const manager = (await t.must('ada', 'POST', '/roles', { name: 'Caretaker', rank: 45, permissions: ['record.read', 'access.manage', 'base.manage', 'schema.manage'] })).id;
    await t.person('cleo', null);
    const workspace = String(t.db.prepare('SELECT workspace_id AS id FROM bases WHERE id = ?').get(t.base)?.['id']);
    await t.must('ada', 'PUT', `/workspaces/${workspace}/access`, { principal: { type: 'user', id: t.people.get('cleo') }, scope: { level: 'workspace', id: workspace }, role: manager });
    await t.signIn('cleo');
    const { id, secret } = await t.linkTo();
    const opened = async () => (await t.records(secret)).status === 200;
    for (const [remove, what] of [[t.inBase, t.base], [`/workspaces/${workspace}`, workspace]] as const) {
      for (const [who, stays] of [['ada', true], ['cleo', false]] as const) {
        await t.confirm(who);
        await t.confirm();
        await t.must('ada', 'DELETE', remove);
        expect(await opened()).toBe(false);
        await t.must(who, 'POST', '/trash/restore', { id: what });
        expect([what, who, await opened()]).toEqual([what, who, stays]);
      }
      expect((await t.update(id, { isOn: true })).status).toBe(200);
      expect(await opened()).toBe(true);
    }
  }, 60_000);
});

describe('changing a link', () => {
  it('says yes to a page only where it is named, whatever else opens wider', async () => {
    const { id, secret } = await s.linkTo([page, s.jobsPage], { password: 'long enough', expiresAt: new Date(s.clock.ms + 86_400_000).toISOString() });
    await s.save(page, list(source(s.tasks, [s.name, s.notes])), 'dora');
    expect((await s.publish(await s.readDraft(page), 'dora')).status).toBe(200);
    for (const change of [{ expiresAt: null }, { isOn: false }, { isOn: true }, { password: null }, { name: 'Another' }]) {
      expect([change, (await s.update(id, change)).status]).toEqual([change, 200]);
      if ('isOn' in change && !change.isOn) continue;
      expect((await summary(id)).pages.map(({ pageId, isLeftOut }: { pageId: string; isLeftOut: boolean }) => [pageId, isLeftOut]).sort()).toEqual([[page, true], [s.jobsPage, false]].sort());
    }
    expect([await isOpen(page, secret), await isOpen(s.jobsPage, secret)]).toEqual([false, true]);
  });
  it('says yes only to what was on the screen', async () => {
    const seen = await s.seen([page]);
    await field(label, { type: 'formula', options: { formula: `{${s.notes}}` } });
    const changed = { code: 'conflict', path: ['pages', 0, 'version'] };
    expect((await s.update(link.id, { pages: seen })).body.error).toMatchObject(changed);
    const made = (version: string) => s.send('ada', 'POST', s.linksAt, { name: 'x', expiresAt: null, pages: [{ pageId: page, version }] });
    expect((await made(seen[0]!.version)).body.error).toMatchObject(changed);
    expect((await made((await s.seen([page]))[0]!.version)).status).toBe(200);
    // The version of one page is good for that page, and it is no fingerprint that somebody could work out.
    const [one, other] = await s.seen([page, s.jobsPage]);
    expect((await s.update(link.id, { pages: [{ pageId: page, version: other!.version }] })).body.error).toMatchObject(changed);
    expect(JSON.stringify(s.db.prepare('SELECT approved FROM view_link_pages').all())).not.toContain(one!.version);
  });
});
