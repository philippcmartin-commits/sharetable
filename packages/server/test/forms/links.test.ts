import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { FormField } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { refused } from '../automationApi/office.ts';
import { ask, house, when } from './house.ts';
import type { House, Kind } from './house.ts';

/** Who may publish a form for strangers, and who may close it. */
let h: House;
const ids: Record<string, string> = {};
beforeAll(async () => {
  h = await house();
  // Everything but the separate permission; with it; and only the right to manage access.
  ids['cy'] = await h.person('cy', 'creator');
  ids['pat'] = await h.person('pat', 'creator');
  await h.must('ada', 'PUT', `${h.inBase}/permissions`, { principal: { type: 'user', id: ids['pat'] }, scope: { level: 'base', id: h.base }, permission: 'form.publishLink' });
  const guard = (await h.must('ada', 'POST', '/roles', { name: 'Guard', rank: 10, permissions: ['record.read', 'access.manage'] })).id;
  ids['gus'] = await h.person('gus', guard);
  await h.person('eve', 'editor');
  for (const who of ['pat', 'gus', 'cy']) await h.signIn(who);
}, 60_000);

const publishAs = async (who: string, form: string) => {
  await h.must(who, 'POST', '/session/confirm', { password: PASSWORD });
  return h.send(who, 'POST', `${h.formOf(form)}/links`, { name: 'Link' });
};
const forPat = { type: 'user', id: () => ids['pat'] };
const withRule = async (tableId: string, body: { fieldId?: string; access?: string; filter?: object }, work: () => Promise<void>) => {
  const principal = { type: forPat.type, id: forPat.id() };
  const { id } = body.fieldId ? await h.must('ada', 'PUT', `${h.inBase}/field-rules`, { principal, ...body }) : await h.must('ada', 'PUT', `${h.inBase}/record-rules`, { principal, tableId, records: body.filter });
  await work();
  await h.must('ada', 'DELETE', `${h.inBase}/rules/${id}`);
};

describe.each<Kind>(['view', 'page'])('publishing a %s', (kind) => {
  it('needs the separate permission', async () => {
    const form = await h.form(kind, [ask(h.name)]);
    await refused(publishAs('cy', form), 'notAllowed');
    await refused(publishAs('gus', form), 'notAllowed');
    const { status, body } = await publishAs('pat', form);
    expect([status, body.secret]).toEqual([200, expect.stringMatching(/^sharetable_form_[\w-]{43}$/)]);
    expect((await h.open(body.secret)).status).toBe(200);
  });
  it('needs everything that the form gives', async () => {
    const form = async (...fields: FormField[]) => h.form(kind, fields);
    const fine = await form(ask(h.name));
    const hidden = await form(ask(h.name), ask(h.notes, { asked: false, defaultValue: 'x' }));
    const offers = await form(ask(h.name), ask(h.project, { linkChoices: when(h.stage, 'is', 'open') }));
    const ok = async (id: string) => { expect((await publishAs('pat', id)).status).toBe(200); };
    for (const id of [fine, hidden, offers]) await ok(id);
    for (const access of ['readOnly', 'hidden']) await withRule(h.tasks, { fieldId: h.notes, access }, async () => { await refused(publishAs('pat', hidden), 'notAllowed', 'cannot change'); await ok(fine); });
    await withRule(h.projects, { fieldId: h.stage, access: 'hidden' }, async () => { await refused(publishAs('pat', offers), 'notAllowed', 'cannot see completely'); await ok(fine); });
    await withRule(h.projects, { fieldId: h.title, access: 'hidden' }, async () => { await refused(publishAs('pat', offers), 'notAllowed', 'cannot see completely'); });
    await withRule(h.projects, { filter: when(h.stage, 'is', 'open') }, async () => { await refused(publishAs('pat', offers), 'notAllowed', 'cannot see completely'); await ok(fine); });
    await withRule(h.tasks, { filter: when(h.notes, 'is', 'mine') }, async () => { await refused(publishAs('pat', fine), 'notAllowed', 'see all of them'); });
  });
  it('needs to see the people and records that every answer will name', async () => {
    const [seen, unseen] = [await h.makeProject('Seen', 'open'), await h.makeProject('Unseen', 'shut')];
    const naming = (id: string) => h.form(kind, [ask(h.name), ask(h.project, { asked: false, defaultValue: [id] })]);
    const [fine, refusedOne] = [await naming(seen), await naming(unseen)];
    await withRule(h.projects, { filter: when(h.stage, 'is', 'open') }, async () => {
      await refused(publishAs('pat', refusedOne), 'notAllowed', 'fills in a person or a record');
      expect((await publishAs('pat', fine)).status).toBe(200);
    });
    expect((await publishAs('pat', refusedOne)).status).toBe(200);
  });
  it('is refused for a form that nobody could send', async () => {
    await refused(publishAs('ada', await h.form(kind, [ask(h.owner, { required: true }), ask(h.name)])), 'conflict');
    await refused(publishAs('ada', await h.form(kind, [ask(h.project, { required: true }), ask(h.name)])), 'conflict');
    await refused(publishAs('ada', await h.form(kind, [ask(h.owner)])), 'conflict', 'asks nothing');
  });
  it('again, on again and longer need the same, a name and switching off do not', async () => {
    const form = await h.form(kind, [ask(h.name)]);
    const { id, secret } = await h.publish(form);
    const change = (who: string, changes: object) => h.send(who, 'PATCH', `${h.formOf(form)}/links/${id}`, changes);
    await withRule(h.tasks, { fieldId: h.name, access: 'readOnly' }, async () => {
      for (const opens of [{ publishAgain: true }, { isOn: true }, { expiresAt: null }, { mostAnswers: null }]) await refused(change('pat', opens), 'notAllowed');
      expect((await change('pat', { name: 'Other', isOn: false })).status).toBe(200);
    });
    expect((await h.open(secret)).code).toBe('notFound');
    expect((await change('pat', { isOn: true })).status).toBe(200);
    expect((await h.open(secret)).status).toBe(200);
  });
  it('on again needs what the old copy gives, not only what the form asks now', async () => {
    const form = await h.form(kind, [ask(h.name), ask(h.notes)]);
    const { id, secret } = await h.publish(form);
    await h.link(form, id, { isOn: false });
    await h.change(form, [ask(h.name)]);
    const change = (changes: object) => h.send('pat', 'PATCH', `${h.formOf(form)}/links/${id}`, changes);
    await withRule(h.tasks, { fieldId: h.notes, access: 'readOnly' }, async () => {
      for (const opens of [{ isOn: true }, { expiresAt: null }, { mostAnswers: 5 }]) await refused(change(opens), 'notAllowed', 'cannot change');
      expect((await change({ isOn: true, publishAgain: true })).status).toBe(200);
    });
    expect((await h.open(secret)).body.questions).toHaveLength(1);
  });
  it('whoever manages access sees all links and can close them, and nothing more', async () => {
    const form = await h.form(kind, [ask(h.name)]);
    const { id, secret } = await h.publish(form, { name: 'Trade fair' });
    const all = (await h.must('gus', 'GET', `${h.inBase}/form-links`)).links;
    expect(all.find((link: { id: string }) => link.id === id)).toEqual({
      id, formId: form, name: 'Trade fair', isOn: true, expiresAt: null, mostAnswers: null, answers: 0, publishedAt: expect.any(String), publishedBy: { id: expect.any(String), name: 'Ada' }, hasChanges: false, problem: null,
    });
    const change = (changes: object) => h.send('gus', 'PATCH', `${h.formOf(form)}/links/${id}`, changes);
    expect((await change({ isOn: false })).status).toBe(200);
    expect((await h.open(secret)).code).toBe('notFound');
    await refused(change({ isOn: true }), 'notAllowed');
    for (const who of ['eve', 'cy']) await refused(h.send(who, 'GET', `${h.formOf(form)}/links`), 'notAllowed');
  });
});

it('a link goes on when its publisher loses the right or the account', async () => {
  const form = await h.form('view', [ask(h.name)]);
  const { secret } = (await publishAs('pat', form)).body;
  await withRule(h.tasks, { fieldId: h.name, access: 'hidden' }, async () => { expect((await h.fill(secret, { [h.name]: 'Goes on' })).status).toBe(200); });
});
it('a personal view cannot be published, and a view that becomes personal closes its links', async () => {
  const config = { type: 'form', title: '', intro: '', thanks: '', fields: [ask(h.name)] };
  const { id } = await h.must('pat', 'POST', `${h.table}/views`, { name: 'Mine', personal: true, config });
  await refused(publishAs('pat', id), 'conflict', 'personal');
  await refused(publishAs('ada', id), 'notFound');
  // Another one who may publish, but doesn't manage access, doesn't learn that it exists.
  const tom = await h.person('tom', 'creator');
  await h.must('ada', 'PUT', `${h.inBase}/permissions`, { principal: { type: 'user', id: tom }, scope: { level: 'base', id: h.base }, permission: 'form.publishLink' });
  await h.signIn('tom');
  const none = await h.send('tom', 'GET', `${h.formOf(newId('view'))}/links`);
  expect([none.code, (await h.send('tom', 'GET', `${h.formOf(id)}/links`)).body]).toEqual(['notFound', none.body]);
  await h.must('pat', 'PUT', `${h.table}/views/${id}`, { personal: false });
  const { secret } = (await publishAs('pat', id)).body;
  expect((await h.open(secret)).status).toBe(200);
  await h.must('pat', 'PUT', `${h.table}/views/${id}`, { personal: true });
  expect((await h.open(secret)).code).toBe('notFound');
});
it('a link of another form, another base or that does not exist answers the same', async () => {
  const [form, other] = [await h.form('view', [ask(h.name)]), await h.form('view', [ask(h.name)])];
  const { id } = await h.publish(form);
  const { id: base } = await h.must('ada', 'POST', `/workspaces/${h.workspaceId}/bases`, { name: 'Other', timeZone: 'UTC' });
  const missing = await h.send('ada', 'DELETE', `${h.formOf(form)}/links/${newId('formLink')}`);
  expect(missing.code).toBe('notFound');
  for (const path of [`${h.formOf(other)}/links/${id}`, `/bases/${base}/forms/${form}/links/${id}`]) expect((await h.send('ada', 'DELETE', path)).body).toEqual(missing.body);
  expect((await h.must('ada', 'GET', `/bases/${base}/form-links`)).links).toEqual([]);
  await h.must('ada', 'DELETE', `${h.formOf(form)}/links/${id}`);
  expect(await h.links(form)).toEqual([]);
});
it('the secret is stored as a hash, and never shown again', async () => {
  const form = await h.form('view', [ask(h.name)]);
  const { id, secret } = await h.publish(form);
  await h.fill(secret, { [h.name]: 'x' });
  await h.link(form, id, { name: 'Renamed' });
  const tables = h.db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((row) => String(row['name']));
  const stored = JSON.stringify(tables.map((name) => h.db.prepare(`SELECT * FROM ${name}`).all()));
  expect(stored).not.toContain(secret.slice(-43));
  expect(JSON.stringify(await h.links(form))).not.toContain('secret');
  const [entry] = h.db.prepare("SELECT target_id, details FROM audit_log WHERE action = 'createFormLink' ORDER BY seq DESC LIMIT 1").all();
  expect(entry).toEqual({ target_id: id, details: JSON.stringify({ formId: form, result: 'done' }) });
});
