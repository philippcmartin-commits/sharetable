import { beforeAll, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { refused } from '../automationApi/office.ts';
import { ask, house, when } from './house.ts';
import type { House } from './house.ts';

/** A form is no way around what its builder may not see or open. Pat publishes links, Cy may do everything but that. */
let h: House;
const ids: Record<string, string> = {};
/** Of each project, looked up at its client. */
let rate: Id<'field'>;
let rateOfProject: Id<'field'>;
beforeAll(async () => {
  h = await house();
  for (const who of ['pat', 'cy']) ids[who] = await h.person(who, 'creator');
  await h.must('ada', 'PUT', `${h.inBase}/permissions`, { principal: { type: 'user', id: ids['pat'] }, scope: { level: 'base', id: h.base }, permission: 'form.publishLink' });
  for (const who of ['pat', 'cy']) await h.signIn(who);
  const clients = (await h.must('ada', 'POST', `${h.inBase}/tables`, { name: 'Clients', fields: [{ name: 'Name', type: 'text', options: {} }, { name: 'Rate', type: 'text', options: {} }] })).id;
  const [name, itsRate] = h.db.prepare('SELECT id FROM fields WHERE table_id = ? ORDER BY position').all(clients).map((row) => row['id']) as [Id<'field'>, Id<'field'>];
  const add = async (type: string, options: object) => (await h.must('ada', 'POST', `${h.inBase}/tables/${h.projects}/fields`, { name: `A ${type}`, type, options })).id as Id<'field'>;
  const client = await add('link', { tableId: clients });
  rate = itsRate;
  rateOfProject = await add('lookup', { linkFieldId: client, targetFieldId: rate, filter: null });
  for (const [project, its] of [['Cheap', 'low'], ['Dear', 'high']] as const) await h.add(h.projects, { [h.title]: project, [client]: [await h.add(clients, { [name]: `Client of ${project}`, [rate]: its })] });
}, 60_000);
const hidden = async (who: string, fieldId: string, work: () => Promise<void>) => {
  const { id } = await h.must('ada', 'PUT', `${h.inBase}/field-rules`, { principal: { type: 'user', id: ids[who] }, fieldId, access: 'hidden' });
  await work();
  await h.must('ada', 'DELETE', `${h.inBase}/rules/${id}`);
};
const publishAs = async (who: string, form: string) => {
  await h.must(who, 'POST', '/session/confirm', { password: PASSWORD });
  return h.send(who, 'POST', `${h.formOf(form)}/links`, { name: 'Link' });
};

it('the choices tell nothing of a value that a lookup keeps from the builder', async () => {
  const questions = [ask(h.name), ask(h.project, { linkChoices: when(rateOfProject, 'contains', 'high') })];
  const form = await h.form('view', questions);
  const { secret } = (await publishAs('pat', form)).body;
  // Both names have it.
  expect((await h.search(secret, h.project, 'ea')).body.choices).toMatchObject([{ name: 'Dear' }]);
  await hidden('pat', rate, async () => {
    await refused(publishAs('pat', form), 'notAllowed', 'cannot see completely');
    // Nor in a form that Pat only fills in, or makes for nobody else.
    expect((await h.must('pat', 'GET', h.formOf(form))).questions).toHaveLength(1);
    await refused(h.send('pat', 'POST', `${h.formOf(form)}/choices`, { fieldId: h.project, search: 'ea' }), 'notFound');
    await refused(h.send('pat', 'POST', `${h.table}/views`, { name: 'Own', personal: true, config: h.viewConfig(questions) }), 'invalidValue', 'cannot see');
  });
});
it('a form cannot be saved with a record that its builder does not see', async () => {
  const [seen, unseen] = [await h.makeProject('Seen', 'open'), await h.makeProject('Unseen', 'shut')];
  const { id } = await h.must('ada', 'PUT', `${h.inBase}/record-rules`, { principal: { type: 'user', id: ids['cy'] }, tableId: h.projects, records: when(h.stage, 'is', 'open') });
  const save = (project: string, more: object = {}) => h.send('cy', 'POST', `${h.table}/views`, { name: 'Fixed', config: h.viewConfig([ask(h.name), ask(h.project, { asked: false, defaultValue: [project] })]), ...more });
  for (const more of [{}, { personal: true }]) {
    await refused(save(unseen, more), 'notAllowed', 'a person or a record');
    // One that is gone, or never was, does nothing.
    for (const project of [seen, newId('record')]) expect((await save(project, more)).status).toBe(200);
  }
  await h.must('ada', 'DELETE', `${h.inBase}/rules/${id}`);
  expect((await save(unseen)).status).toBe(200);
});
it('a form or a table that comes back is open again only if whoever brings it back may open it', async () => {
  const restore = (who: string, id: string) => h.must(who, 'POST', `${h.inBase}/trash/restore`, { id });
  for (const what of ['view', 'table']) {
    const table = (await h.must('ada', 'POST', `${h.inBase}/tables`, { name: `For ${what}`, fields: [{ name: 'Name', type: 'text', options: {} }] })).id;
    const name = h.db.prepare('SELECT id FROM fields WHERE table_id = ?').get(table)?.['id'] as Id<'field'>;
    const path = `${h.inBase}/tables/${table}`;
    const form = (await h.must('ada', 'POST', `${path}/views`, { name: 'Form', config: h.viewConfig([ask(name)]) })).id;
    const { id, secret } = await h.publish(form);
    const [address, gone] = what === 'view' ? [`${path}/views/${form}`, form] : [path, table];
    for (const [who, isOpen] of [['pat', true], ['cy', false]] as const) {
      await h.must('ada', 'DELETE', address);
      expect((await h.open(secret)).code).toBe('notFound');
      await restore(who, gone);
      expect([what, who, (await h.open(secret)).status === 200]).toEqual([what, who, isOpen]);
    }
    // Only closed: somebody who may opens it again.
    await h.must('pat', 'POST', '/session/confirm', { password: PASSWORD });
    await h.must('pat', 'PATCH', `${h.formOf(form)}/links/${id}`, { isOn: true });
    expect((await h.open(secret)).status).toBe(200);
  }
});
