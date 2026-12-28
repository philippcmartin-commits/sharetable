import { randomUUID } from 'node:crypto';
import type { Cause, Id } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { readTrashed, restoreRecords } from '../../src/data/records/trash.ts';
import { from, say, update } from '../automations/running.ts';
import { refused } from '../automationApi/office.ts';
import { aiProgram } from '../mcp/client.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

/** Ada owns both bases. What she can't do here, nobody can. */
let h: House;
let copy: Copy;
let id: Id<'record'>;
let title: Id<'field'>;
let hours: Id<'field'>;
beforeAll(async () => {
  h = await house();
  await h.work.add(h.work.tasks, { [h.work.name]: 'Poster', [h.work.hours]: 1 });
  copy = await h.sync([h.work.name, h.work.hours, h.work.status], { back: [h.work.name] });
  const taken = await h.work.add(h.work.tasks, { [h.work.name]: 'Taken away' });
  await h.settled();
  await h.trash(h.work.base, h.work.tasks, [taken]);
  await h.settled();
  [title, hours] = [copy.of(h.work.name), copy.of(h.work.hours)];
  id = (await h.rows(h.clients, copy.tableId))[0]!.id;
});
const records = () => `${h.tableOf(h.clients, copy.tableId)}/records`;

describe('a field that does not go back is closed', () => {
  it('for every kind of cause, in the one place where records are saved', () => {
    const { store } = h.work.running.parts;
    const vias: Cause['via'][] = ['app', 'api', 'ai', 'form', 'import', 'automation', 'system'];
    for (const via of vias) {
      const change = (work: Parameters<typeof store.transaction>[2]) => () => store.transaction(h.clients, { userId: null, via }, work, () => undefined);
      expect(change((stage) => { stage.setCell(copy.tableId, id, hours, 5, true); }), via).toThrow(/takes no changes of the field "Hours"/);
      expect(change((stage) => { stage.trash(copy.tableId, id); }), via).toThrow(/deleted/);
      expect(change((stage) => { stage.setCell(copy.tableId, id, title, 'Poster', true); }), via).not.toThrow();
    }
    // The table has a record in the trash that the sync took away.
    const gone = store.db.prepare('SELECT * FROM records WHERE table_id = ? AND deleted_at IS NOT NULL').get(copy.tableId);
    const trashed = store.lookAtBase(h.clients)!;
    try {
      const table = trashed.stage.schema.tables.get(copy.tableId)!;
      expect(() => store.transaction(h.clients, { userId: null, via: 'system' }, (stage) => { restoreRecords(stage, table, readTrashed(stage, table, [gone!['id'] as Id<'record'>])); }, () => undefined)).toThrow(/decides itself which records come back/);
    } finally { trashed.release(); }
    const other = { userId: null, via: 'sync', sync: { syncId: 'synSomeOtherSync1' as Id<'sync'>, passes: 1 } } as const;
    expect(() => store.transaction(h.clients, other, (stage) => { stage.setCell(copy.tableId, id, hours, 5, true); }, () => undefined)).toThrow();
  });
  it('for tokens and programs with an AI', async () => {
    await h.work.must('ada', 'PATCH', '/ai/settings', { isOn: true });
    const { secret } = await h.work.must('ada', 'POST', '/me/tokens', { name: 'T', baseIds: [h.clients], canWrite: true });
    const headers = { authorization: `Bearer ${secret}`, 'content-type': 'application/json' };
    const ask = async (method: string, path: string, body: object) => (await fetch(`${h.work.running.url}/api/v1${path}`, { method, headers, body: JSON.stringify(body) })).json() as Promise<{ error?: { code: string } }>;
    expect((await ask('PATCH', records(), { records: [{ id, fields: { [hours]: 5 } }] })).error?.code).toBe('notAllowed');
    expect((await ask('POST', records(), { records: [{ fields: { [title]: 'New' } }] })).error?.code).toBe('notAllowed');
    expect((await ask('PUT', records(), { matchBy: [title], records: [{ fields: { [title]: 'New' } }] })).error?.code).toBe('notAllowed');
    expect((await ask('POST', `${records()}/delete`, { ids: [id] })).error?.code).toBe('notAllowed');
    const ai = aiProgram(h.work.running.url, { authorization: `Bearer ${secret}` });
    const tool = (await ai.tools()).find(({ name }) => /update_?records/i.test(name)).name;
    expect((await ai.call(tool, { baseId: h.clients, tableId: copy.tableId, records: [{ id, fields: { [hours]: 5 } }] })).isError).toBe(true);
  });
  it('for a value from the history', async () => {
    await h.work.change((await h.rows(h.work.base, h.work.tasks))[0]!.id, { [h.work.hours]: 2 });
    await h.settled();
    const { entries } = await h.work.must('ada', 'GET', `${records()}/${id}/history`);
    const entry = entries.find((one: { changes: object }) => hours in one.changes);
    await refused(h.work.send('ada', 'POST', `${records()}/${id}/history/restore`, { entry: entry.id, fieldId: hours }), 'notAllowed');
  });
  it('for an automation: it can\'t be published, and one that was fails with a reason', async () => {
    const all = `/bases/${h.clients}/automations`;
    const { id: automation } = await h.work.must('ada', 'POST', all, { name: 'A', draft: {
      trigger: { type: 'recordUpdated', tableId: copy.tableId, viewId: null, fieldIds: [title] }, steps: [update(copy.tableId, from('trigger', 'id'), { [hours]: say('7') })],
    } });
    const publish = `${all}/${automation}/publish`;
    await refused(h.work.send('ada', 'POST', publish, { andSwitchOn: true }), 'invalidValue', /cannot edit “Hours”/);
    const goingBack = (...ids: string[]) => h.work.must('ada', 'PATCH', `${h.syncsOf(h.clients)}/${copy.id}`, { fields: [h.work.name, h.work.hours, h.work.status].map((fieldId) => ({ fieldId, goesBack: ids.includes(fieldId) })) });
    await goingBack(h.work.name, h.work.hours);
    await h.work.must('ada', 'POST', publish, { andSwitchOn: true });
    await goingBack(h.work.name);
    await h.settled();
    await h.change(h.clients, copy.tableId, id, { [title]: 'Poster B' });
    await h.settled();
    const [run] = (await h.work.must('ada', 'GET', `/bases/${h.clients}/runs`)).runs;
    expect(run).toMatchObject({ status: 'failed', error: expect.stringContaining('Hours') });
    expect((await h.rows(h.clients, copy.tableId))[0]!.fields[hours]).toBe(2);
    await h.work.must('ada', 'POST', `${all}/${automation}/state`, { on: false });
  });
  it('for a form, which cannot be sent and does not ask for what it cannot write', async () => {
    const question = (fieldId: string) => ({ fieldId, required: false, showIf: null, linkChoices: null });
    const { id: form } = await h.work.must('ada', 'POST', `${h.tableOf(h.clients, copy.tableId)}/views`, { name: 'F', config: { type: 'form', title: 'F', intro: '', thanks: '', fields: [question(title), question(hours)] } });
    const at = `/bases/${h.clients}/forms/${form}`;
    await refused(h.work.send('ada', 'POST', at, { values: { [title]: 'By form' }, key: randomUUID() }), 'notAllowed');
    await h.work.must('ada', 'PATCH', `${h.syncsOf(h.clients)}/${copy.id}`, { mayCreate: true });
    const open = await h.work.must('ada', 'GET', at);
    expect(JSON.stringify(open)).not.toContain(hours);
    await h.work.must('ada', 'POST', at, { values: { [title]: 'By form' }, key: randomUUID() });
    await h.settled();
    expect(await h.column(h.work.base, h.work.tasks, h.work.name)).toContain('By form');
  });
  it('for its type, its options, its default value and the trash, but not for its name and place', async () => {
    const at = `${h.tableOf(h.clients, copy.tableId)}/fields`;
    await refused(h.work.send('ada', 'PATCH', `${at}/${hours}`, { field: { type: 'text', options: {} }, acceptLoss: true }), 'notAllowed');
    await refused(h.work.send('ada', 'PATCH', `${at}/${copy.of(h.work.status)}`, { field: { type: 'singleSelect', options: { options: [] } }, acceptLoss: true }), 'notAllowed');
    await refused(h.work.send('ada', 'PATCH', `${at}/${hours}`, { field: { default: { is: 'value', value: 3 } } }), 'notAllowed');
    await refused(h.work.send('ada', 'DELETE', `${at}/${hours}`), 'notAllowed');
    await h.work.must('ada', 'PATCH', `${at}/${hours}`, { field: { name: 'Effort', description: 'Ours' } });
    await h.work.must('ada', 'PATCH', `${h.tableOf(h.work.base, h.work.tasks)}/fields/${h.work.hours}`, { field: { name: 'Time' } });
    await h.settled();
    expect(h.work.db.prepare('SELECT name FROM fields WHERE id = ?').get(hours)?.['name']).toBe('Effort');
  });
});
