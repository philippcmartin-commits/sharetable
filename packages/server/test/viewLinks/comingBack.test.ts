import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { list, source, when } from '../pages/studio.ts';
import { HIDDEN, shop } from './shop.ts';
import type { Shop } from './shop.ts';

/** Dora builds and may not share, Ada may. What was in the trash, and links that are off, while something changed. */
let s: Shop;
let page: Id<'page'>;
let link: { id: string; secret: string };
let inner: Id<'field'>;
let outer: Id<'field'>;
let round = 0;
beforeAll(async () => { s = await shop(); await s.withoutGuest(); await s.person('dora', 'creator'); }, 60_000);
beforeEach(async () => {
  round += 1;
  inner = await s.field(s.tasks, `Inner ${round}`, 'formula', { formula: `{${s.name}} & "!"` });
  outer = await s.field(s.tasks, `Outer ${round}`, 'formula', { formula: `{${inner}} & "?"` });
  page = await s.page(list(source(s.tasks, [s.name, outer])), `Page ${round}`);
  link = await s.linkTo([page]);
});
const fieldAt = (id: string, table: string = s.tasks) => `${s.inBase}/tables/${table}/fields/${id}`;
const formula = (id: string, text: string, who: string, more: object = {}) => s.must(who, 'PATCH', fieldAt(id), { field: { type: 'formula', options: { formula: text } }, ...more });
const remove = (path: string, who = 'ada') => s.must(who, 'DELETE', path);
const back = async (id: string, who = 'ada'): Promise<string> => (await s.must(who, 'POST', `${s.inBase}/trash/restore`, { id })).warnings.join('\n');
const text = async (secret = link.secret, pageId: string = page) => { const { status, text: found } = await s.records(secret, {}, { pageId }); return status === 200 ? found : 'closed'; };
const isLeftOut = async (id = link.id) => (await s.links()).find((one: { id: string }) => one.id === id).pages[0].isLeftOut;
const everyone = { principal: { type: 'everyone' } };
const LEFT_OUT = () => new RegExp(`“Page ${round}” is left out of its links now`);

describe('what comes back from the trash', () => {
  it('opens nothing that was changed behind it in the meantime, whoever brings it back, and says so', async () => {
    await remove(fieldAt(outer));
    expect(await text()).toContain('Roof');
    await formula(inner, `{${s.notes}}`, 'dora');
    expect(await text()).toContain('Roof');
    expect(await back(outer)).toMatch(LEFT_OUT());
    expect([await text(), await isLeftOut()]).toEqual(['closed', true]);
    // Somebody who may share looks at it and confirms it, and only then strangers see it.
    expect((await s.update(link.id, { pages: await s.seen([page]) })).status).toBe(200);
    expect(await text()).toContain(`${HIDDEN} note`);
  });
  it('goes on being shown if it is exactly what somebody had said yes to, and nothing else is said', async () => {
    await remove(fieldAt(outer));
    expect(await text()).not.toContain('Roof!?');
    expect(await back(outer)).toBe('');
    expect(await text()).toContain('Roof!?');
    // Only the last step is remembered.
    const both = await s.page(list(source(s.tasks, [s.name, outer, s.hours])), `Both ${round}`);
    const { secret } = await s.linkTo([both]);
    await remove(fieldAt(outer));
    await remove(fieldAt(s.hours));
    await back(s.hours);
    expect(await text(secret, both)).toContain('Roof');
    await back(outer);
    expect(await text(secret, both)).toBe('closed');
  });
  it('is no yes to a change of somebody with the right either, if that was not shown at the time', async () => {
    await remove(fieldAt(outer));
    await formula(inner, `{${s.notes}}`, 'ada');
    expect(await back(outer)).toMatch(LEFT_OUT());
    expect(await text()).toBe('closed');
  });
  it('is closed when a rule for everyone on it was taken away while it was in the trash', async () => {
    const { id } = await s.must('ada', 'PUT', `${s.inBase}/field-rules`, { ...everyone, fieldId: outer, access: 'hidden' });
    expect(await text()).not.toContain('Roof!?');
    await remove(fieldAt(outer));
    await s.must('ada', 'DELETE', `${s.inBase}/rules/${id}`);
    expect(await back(outer)).toMatch(LEFT_OUT());
    expect(await text()).toBe('closed');
  });
  it('is closed when the table that a link leads to has other rules for everyone by now', async () => {
    const rule = await s.must('ada', 'PUT', `${s.inBase}/record-rules`, { ...everyone, tableId: s.clients, records: when(s.client, 'is', 'Harbour') });
    const named = await s.page(list(source(s.tasks, [s.name, s.owner])), `Names ${round}`);
    const { secret } = await s.linkTo([named]);
    expect(await text(secret, named)).not.toContain('Tower');
    await remove(fieldAt(s.owner));
    await s.must('ada', 'DELETE', `${s.inBase}/rules/${rule.id}`);
    expect(await text(secret, named)).toContain('Roof');
    expect(await back(s.owner)).toMatch(/is left out of its links now|are left out of their links now/);
    expect(await text(secret, named)).toBe('closed');
  });
  it('as a table, a page or an interface says so too', async () => {
    for (const [path, id] of [[`${s.inBase}/tables/${s.tasks}`, s.tasks], [s.at(page), page], [s.inPortal, s.portal]] as const) {
      const table = id === s.tasks;
      await remove(path);
      if (!table) await formula(inner, `{${s.name}} & "${id}"`, 'ada');
      else s.db.prepare("INSERT INTO record_rules (id, table_id, principal_type, principal_id, records) VALUES (?, ?, 'everyone', '', '\"all\"')").run(newId('rule'), s.tasks);
      expect([id, await back(id)]).toEqual([id, expect.stringMatching(/left out of (its|their) links now/)]);
      expect([id, await text()]).toEqual([id, 'closed']);
      if (table) await s.dropRules();
      expect((await s.update(link.id, { pages: await s.seen([page]) })).status).toBe(200);
      expect(await text()).toContain('Roof');
    }
  });
});

describe('a link that nobody can use at the moment', () => {
  it('gets no yes to what somebody changes, and shows nothing of it when it is switched on', async () => {
    const [over, away] = [await s.linkTo([page], { expiresAt: new Date(s.clock.ms + 60_000).toISOString() }), await s.linkTo([page])];
    await s.update(away.id, { isOn: false });
    s.clock.ms += 120_000;
    expect((await formula(inner, `{${s.notes}}`, 'ada', { dryRun: true })).warnings.join()).toMatch(/Everybody with a link/);
    await formula(inner, `{${s.notes}}`, 'ada');
    expect(await text()).toContain(`${HIDDEN} note`);
    expect((await s.update(over.id, { expiresAt: null })).status).toBe(200);
    expect((await s.update(away.id, { isOn: true })).status).toBe(200);
    for (const { id, secret } of [over, away]) expect([await text(secret), await isLeftOut(id)]).toEqual(['closed', true]);
  });
  it('is not mentioned when nobody could see the change', async () => {
    await s.update(link.id, { isOn: false });
    expect((await formula(inner, `{${s.notes}}`, 'ada', { dryRun: true })).warnings).toEqual([]);
  });
  it('is a trial, too', async () => {
    const { body: { secret } } = await s.send('ada', 'POST', `${s.linksAt}/preview`, { pages: [{ pageId: page }] });
    expect(await text(secret)).toContain('Roof!?');
    await formula(inner, `{${s.notes}}`, 'ada');
    expect(await text(secret)).toBe('closed');
  });
  it('keeps its page out after a new name, and a deleted field can still come back to it', async () => {
    await remove(fieldAt(outer));
    expect((await s.update(link.id, { name: 'Another name' })).status).toBe(200);
    await back(outer);
    expect(await text()).toContain('Roof!?');
  });
});

describe('what strangers see from now on is said', () => {
  it('before a page is published, by the server', async () => {
    const save = async (who: string) => (await s.save(page, list(source(s.tasks, [s.name, s.notes])), who)).body.linkWarnings;
    expect(await save('dora')).toEqual([expect.stringMatching(/^This page is left out of its links then, until/)]);
    expect(await save('ada')).toEqual([expect.stringMatching(/^Whoever has a link to this page sees at once/)]);
    await s.publish(await s.readDraft(page));
    expect(await text()).toContain(`${HIDDEN} note`);
    expect((await s.readDraft(page)).linkWarnings).toEqual([]);
    await s.update(link.id, { isOn: false });
    await s.save(page, list(source(s.tasks, [s.name])));
    expect((await s.readDraft(page)).linkWarnings).toEqual([]);
  });
  it('when a rule for everyone changes, and nothing for any other rule', async () => {
    const saved = await s.must('ada', 'PUT', `${s.inBase}/field-rules`, { ...everyone, fieldId: outer, access: 'hidden' });
    expect(saved.warnings).toEqual([expect.stringMatching(new RegExp(`“Page ${round}” sees now what this changed`))]);
    expect((await s.must('ada', 'DELETE', `${s.inBase}/rules/${saved.id}`)).warnings).toHaveLength(1);
    expect(await text()).toContain('Roof!?');
    expect((await s.fieldRule('dora', s.hours, 'readOnly')).warnings).toEqual([]);
    const manager = (await s.must('ada', 'POST', '/roles', { name: `Keeper ${round}`, rank: 45, permissions: ['record.read', 'access.manage'] })).id;
    await s.person(`keeper${round}`, manager);
    const again = await s.must('ada', 'PUT', `${s.inBase}/field-rules`, { ...everyone, fieldId: outer, access: 'hidden' });
    await s.confirm(`keeper${round}`);
    expect((await s.must(`keeper${round}`, 'DELETE', `${s.inBase}/rules/${again.id}`)).warnings).toEqual([expect.stringMatching(/left out of its links now/)]);
    expect(await text()).toBe('closed');
    await s.dropRules();
  });
});
