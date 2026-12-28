import { beforeAll, describe, expect, it } from 'vitest';
import { dashboard, list, source, when } from '../pages/studio.ts';
import { HIDDEN, shop } from './shop.ts';
import type { Shop } from './shop.ts';

/** Whoever makes a link gives records to people nobody knows. */
let s: Shop;
beforeAll(async () => {
  s = await shop();
  await s.person('cleo', 'creator');
}, 60_000);
const share = (who: string, level: 'base' | 'interface' = 'interface') => s.must('ada', 'PUT', `${s.inBase}/permissions`, { principal: { type: 'user', id: s.people.get(who) }, scope: { level, id: level === 'base' ? s.base : s.portal }, permission: 'interface.share' });

describe('making a link', () => {
  it('takes a right of its own and all that publishing each page takes', async () => {
    expect((await s.make([s.jobsPage], {}, 'cleo')).code).toBe('notAllowed');
    await share('cleo');
    await s.signIn('cleo');
    expect((await s.make([s.jobsPage], {}, 'cleo')).status).toBe(200);
    await s.must('ada', 'PUT', `${s.inBase}/field-rules`, { principal: { type: 'user', id: s.people.get('cleo') }, fieldId: s.total, access: 'hidden' });
    for (const reply of [await s.make([s.jobsPage], { despiteRules: true }, 'cleo'), await s.send('cleo', 'POST', `${s.linksAt}/preview`, { pages: [{ pageId: s.jobsPage }] })]) {
      expect(reply.body.error).toMatchObject({ code: 'notAllowed', path: ['pages', 0] });
    }
    await s.dropRules();
  });
  it('takes the password again, also for whatever opens an old one wider, and nothing for closing', async () => {
    const { id } = await s.linkTo([s.jobsPage], { expiresAt: new Date(s.clock.ms + 86_400_000).toISOString(), password: 'long enough' });
    const send = (changes: object) => s.send('ada', 'PATCH', `${s.linksAt}/${id}`, changes);
    s.clock.ms += 3_600_000;
    expect((await s.send('ada', 'POST', s.linksAt, { name: 'x', expiresAt: null, pages: await s.seen([s.jobsPage]) })).code).toBe('passwordNeeded');
    for (const wider of [{ isOn: true }, { password: null }, { expiresAt: null }, { expiresAt: new Date(s.clock.ms + 90_000_000).toISOString() }, { pages: await s.seen([s.jobsPage]) }]) expect([wider, (await send(wider)).code]).toEqual([wider, 'passwordNeeded']);
    for (const closer of [{ name: 'Another name' }, { password: 'something new' }, { expiresAt: new Date(s.clock.ms + 60_000).toISOString() }, { isOn: false }]) expect([closer, (await send(closer)).status]).toEqual([closer, 200]);
  });
  it('lets somebody who manages access close a link, but not open one without the right to share', async () => {
    const { id, secret } = await s.linkTo();
    const manager = (await s.must('ada', 'POST', '/roles', { name: 'Doorkeeper', rank: 45, permissions: ['record.read', 'access.manage'] })).id;
    await s.person('dora', manager);
    expect((await s.update(id, { isOn: false }, 'dora')).status).toBe(200);
    expect((await s.open(secret)).status).toBe(404);
    expect((await s.update(id, { isOn: true }, 'dora')).code).toBe('notAllowed');
    expect((await s.make([s.jobsPage], {}, 'dora')).code).toBe('notAllowed');
  });
  it('takes only published pages of this interface, no forms, and an extension only when it is said', async () => {
    const other = (await s.must('ada', 'POST', s.all, { name: 'Other' })).id;
    const elsewhere = await s.must('ada', 'POST', `${s.all}/${other}/pages`, { name: 'P', draft: list(s.jobs()) });
    await s.must('ada', 'POST', `${s.all}/${other}/pages/${elsewhere.id}/publish`, { ifRevision: elsewhere.revision });
    const draft = await s.draft(list(s.jobs()));
    const form = await s.page({ type: 'form', tableId: s.tasks, title: '', intro: '', thanks: '', sendLabel: '', again: true, mayPrefill: false, fields: [{ fieldId: s.name, required: false, help: '', showIf: null, asked: true, linkChoices: null }] });
    for (const id of [elsewhere.id, draft.id, form]) expect((await s.make([id])).body.error).toMatchObject({ code: 'invalidValue', path: ['pages', 0] });
    expect((await s.make([s.jobsPage, s.jobsPage])).code).toBe('invalidRequest');
    expect((await s.make([])).code).toBe('invalidRequest');
    expect((await s.make([s.jobsPage], { expiresAt: undefined })).code).toBe('invalidRequest');
    expect((await s.make([s.jobsPage], { password: 'short' })).code).toBe('invalidRequest');
    const { pages } = await s.must('ada', 'GET', s.linksAt);
    expect(pages.map((page: { id: string }) => page.id)).toEqual([s.jobsPage]);
  });
  it('says that rules for certain people do not count for a stranger, and goes on only when that is confirmed', async () => {
    const guest = { type: 'user', id: s.people.get('guest') };
    await s.must('ada', 'PUT', `${s.inBase}/record-rules`, { principal: guest, tableId: s.tasks, records: when(s.name, 'is', 'Roof') });
    expect((await s.make()).body.error).toMatchObject({ code: 'invalidValue', path: ['despiteRules'] });
    const link = await s.linkTo([s.jobsPage], { despiteRules: true });
    expect((await s.records(link.secret)).body.head.count).toBe(2);
    expect((await s.update(link.id, { isOn: true })).body.error).toMatchObject({ path: ['despiteRules'] });
    expect((await s.update(link.id, { isOn: true, despiteRules: true })).status).toBe(200);
    await s.dropRules();
    // Names of records count too: here the rule is on the table that the links lead to.
    await s.must('ada', 'PUT', `${s.inBase}/record-rules`, { principal: guest, tableId: s.clients, records: 'none' });
    const named = await s.page(list(source(s.tasks, [s.name, s.owner])), 'Named');
    expect((await s.make([named])).body.error).toMatchObject({ path: ['despiteRules'] });
    expect((await s.make([s.jobsPage])).status).toBe(200);
    await s.dropRules();
  });
  it('counts how often it was opened, and lists nothing that opens it', async () => {
    const { id, secret } = await s.linkTo();
    await s.open(secret);
    await s.open(secret);
    await s.open(secret, { again: true });
    await s.look(secret);
    await s.records(secret);
    const answer = await s.must('ada', 'GET', s.linksAt);
    expect(answer.links.find((link: { id: string }) => link.id === id)).toMatchObject({ opened: 2, hasPassword: false, isOn: true, problem: null, keptBy: { name: 'Ada' } });
    expect(JSON.stringify(answer)).not.toContain(secret);
    expect(answer).toMatchObject({ isAllowed: true, reach: null });
  });
});

describe('looking before making', () => {
  it('opens the same page as the link will, for half an hour and only one at a time, and is no link', async () => {
    await s.confirm();
    const before = (await s.links()).length;
    const preview = () => s.must('ada', 'POST', `${s.linksAt}/preview`, { pages: [{ pageId: s.jobsPage }] });
    const first = await preview();
    const link = await s.linkTo();
    // Making the link has ended the trial.
    expect((await s.open(first.secret)).status).toBe(404);
    const [second, third] = [await preview(), await preview()];
    expect([(await s.open(second.secret)).status, (await s.open(third.secret)).status]).toEqual([404, 200]);
    // The addresses of files are signed for one link and one moment.
    const same = (body: object) => JSON.stringify(body, (key, value) => (key === 'url' || key === 'list' || key === 'readAt' ? '' : value));
    expect(same((await s.records(third.secret)).body)).toBe(same((await s.records(link.secret)).body));
    expect((await s.look(third.secret)).body).toEqual((await s.look(link.secret)).body);
    expect((await s.links()).length).toBe(before + 1);
    s.clock.ms += 30 * 60_000;
    expect((await s.open(third.secret)).status).toBe(404);
  });
  it('names what a chart is made of, although the page does not show it as a field', async () => {
    await s.confirm();
    const chart = await s.page({ type: 'dashboard', items: [{ kind: 'chart', title: 'x', width: 6, height: 'medium', source: source(s.tasks, [{ fieldId: s.owner, shown: false }, { fieldId: s.price, shown: false }]), measure: { how: 'sum', fieldId: s.price }, shape: 'bar', groupBy: s.owner, splitBy: null, interval: null }] });
    const { tables } = await s.must('ada', 'POST', `${s.linksAt}/preview`, { pages: [{ pageId: chart }] });
    expect(tables[0]).toMatchObject({ names: [`${HIDDEN} clients`], fields: [{ name: `${HIDDEN} price` }, { name: `${HIDDEN} client` }] });
    const guest = { type: 'user', id: s.people.get('guest') };
    await s.must('ada', 'PUT', `${s.inBase}/record-rules`, { principal: guest, tableId: s.clients, records: 'none' });
    expect((await s.make([chart])).body.error).toMatchObject({ path: ['despiteRules'] });
    await s.dropRules();
  });
  it('follows a lookup to its end, for the names and for the question about rules', async () => {
    const towns = (await s.must('ada', 'POST', `${s.inBase}/tables`, { name: 'Towns', fields: [{ name: 'Town', type: 'text', options: {} }] })).id;
    const town = await s.field(s.clients, 'Town', 'link', { tableId: towns });
    const near = await s.field(s.tasks, 'Town of the client', 'lookup', { linkFieldId: s.owner, targetFieldId: town, filter: null });
    const page = await s.page(list(source(s.tasks, [near, { fieldId: s.price, shown: false }, { fieldId: s.notes, shown: false }], { sort: [{ fieldId: s.price, direction: 'asc' }], filter: when(s.notes, 'isNotEmpty') })), 'Far');
    const preview = async () => (await s.must('ada', 'POST', `${s.linksAt}/preview`, { pages: [{ pageId: page }] })).tables[0];
    await s.confirm();
    const seen = await preview();
    expect([seen.names.toSorted(), seen.hasOtherRules]).toEqual([[`${HIDDEN} clients`, 'Towns'], false]);
    // What decides about the order and the choice of records isn't shown, but it is no secret either.
    expect([seen.fields.map(({ name }: { name: string }) => name), seen.used.toSorted()]).toEqual([['Town of the client'], [`${HIDDEN} price`, 'Notes']]);
    await s.must('ada', 'PUT', `${s.inBase}/record-rules`, { principal: { type: 'user', id: s.people.get('guest') }, tableId: towns, records: 'none' });
    expect((await preview()).hasOtherRules).toBe(true);
    expect((await s.make([page])).body.error).toMatchObject({ path: ['despiteRules'] });
    await s.dropRules();
  });
  it.each([
    ['a sum', 'shown'], ['a count', 'shown'], ['a formula with a sum', 'shown'], ['a sum', 'measured'], ['a sum', 'sorted by'],
  ])('asks about rules on the table that %s is worked out from, also where it is only %s', async (what, how) => {
    const sum = { linkFieldId: s.owner, targetFieldId: s.budget, filter: null, formula: 'SUM(values)' };
    const sumId = what === 'a count' ? null : await s.field(s.tasks, `Sum ${what} ${how}`, 'rollup', sum);
    const id = sumId === null ? await s.field(s.tasks, 'Count', 'count', { linkFieldId: s.owner, filter: null })
      : what === 'a sum' ? sumId : await s.field(s.tasks, 'Doubled', 'formula', { formula: `{${sumId}} * 2` });
    const hidden = { fieldId: id, shown: false };
    const page = await s.page(how === 'shown' ? list(source(s.tasks, [s.name, id]))
      : how === 'measured' ? dashboard({ kind: 'number', source: source(s.tasks, [s.name, hidden]), measure: { how: 'sum', fieldId: id } })
        : list(source(s.tasks, [s.name, hidden], { sort: [{ fieldId: id, direction: 'asc' }] })), `${what} ${how}`);
    await s.must('ada', 'PUT', `${s.inBase}/record-rules`, { principal: { type: 'user', id: s.people.get('guest') }, tableId: s.clients, records: 'none' });
    await s.confirm();
    const [seen] = (await s.must('ada', 'POST', `${s.linksAt}/preview`, { pages: [{ pageId: page }] })).tables;
    expect([seen.names, seen.workedOutFrom, seen.hasOtherRules]).toEqual([[], how === 'sorted by' ? [] : [`${HIDDEN} clients`], true]);
    expect((await s.make([page])).body.error).toMatchObject({ code: 'invalidValue', path: ['despiteRules'] });
    const { secret } = await s.linkTo([page], { despiteRules: true });
    if (what === 'a sum' && how === 'shown') expect((await s.record(secret, s.roof, { pageId: page })).body.fields[id]).toBe(7770777);
    await s.dropRules();
  });
  it('names the tables and fields that everybody will read, and what flows into them', async () => {
    await s.confirm();
    const named = await s.page(list(source(s.tasks, [s.name, s.owner, s.total])), 'Named');
    const { tables, extensions } = await s.must('ada', 'POST', `${s.linksAt}/preview`, { pages: [{ pageId: named }, { pageId: s.jobsPage }] });
    expect(extensions).toEqual([]);
    expect(tables).toHaveLength(1);
    expect(tables[0]).toMatchObject({ name: 'Tasks', names: [`${HIDDEN} clients`], hasOtherRules: false });
    expect([...tables[0].pages].sort()).toEqual(['Jobs', 'Named']);
    const fields = Object.fromEntries(tables[0].fields.map((field: { name: string; drawsOn: string[] }) => [field.name, field.drawsOn]));
    expect(Object.keys(fields).sort()).toEqual(['Files', 'Name', 'Stage', 'Total', `${HIDDEN} client`].sort());
    expect(fields['Total']).toEqual([`${HIDDEN} price`]);
  });
});
