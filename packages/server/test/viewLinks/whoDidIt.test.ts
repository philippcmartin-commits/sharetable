import { beforeAll, describe, expect, it } from 'vitest';
import type { Id, Step } from '@toastable/shared';
import { mailStep } from '../automationMail/studio.ts';
import { create, from, text } from '../automations/running.ts';
import { fakeServer } from '../mail/fakeServer.ts';
import { helpers } from './board.ts';
import type { Helpers } from './board.ts';

/** What a change by link sets off, and who is said to have done it. */
const DAY = 86_400_000;
let s: Helpers;
let link: { id: string; secret: string };
let mails: Awaited<ReturnType<typeof fakeServer>>;
beforeAll(async () => {
  s = await helpers();
  mails = await fakeServer();
  await s.person('ben', 'editor');
  link = await s.linkTo([s.boardPage], { name: 'Summer helpers', mayChange: true, mayDelete: true });
}, 60_000);
const log = (words: string): Step => create(s.log, { [s.entry]: text(`${words} `, from('trigger', 'cells', s.name)) });

describe('the history', () => {
  it('names the link to people of the base, and nobody to everybody else', async () => {
    await s.write(link.secret, s.roof, { [s.name]: 'Roof by a helper' });
    const [entry] = await s.history(s.roof);
    expect(entry).toMatchObject({ via: 'link', by: null, viewLink: 'Summer helpers', changes: { [s.name]: { from: 'Roof', to: 'Roof by a helper' } } });
    expect((await s.history(s.roof, 'ben'))[0]).toMatchObject({ via: 'link', viewLink: 'Summer helpers' });
    // The guest only has the page.
    const [seen] = await s.history(s.roof, 'guest', `?page=${s.boardPage}`);
    expect(seen).toMatchObject({ via: 'link', by: null });
    expect(seen).not.toHaveProperty('viewLink');
    expect(JSON.stringify(await s.cells(s.roof))).not.toContain('Summer helpers');
    const { createdBy, modifiedBy } = s.db.prepare('SELECT created_by AS createdBy, modified_by AS modifiedBy FROM records WHERE id = ?').get(s.roof) as Record<string, unknown>;
    expect([createdBy, modifiedBy]).toEqual([expect.any(String), null]);
  });
  it('brings a value back as after any other change, and what is in the trash too', async () => {
    const [entry] = await s.history(s.roof);
    await s.must('ben', 'POST', `${s.inBase}/tables/${s.tasks}/records/${s.roof}/history/restore`, { entry: entry.id, fieldId: s.name });
    expect((await s.cells(s.roof))[s.name]).toBe('Roof');
    await s.drop(link.secret, s.door);
    await s.must('ada', 'POST', `${s.inBase}/trash/restore`, { id: s.door });
    expect((await s.record(link.secret, s.door, s.onPage)).status).toBe(200);
    expect((await s.history(s.door)).map(({ kind, via }: Record<string, string>) => [kind, via]).slice(0, 2)).toEqual([['recordRestored', 'app'], ['recordDeleted', 'link']]);
  });
  it('is not for strangers, and neither is anything else that the page allows people', async () => {
    const at = `${s.inBase}/tables/${s.tasks}/records/${s.roof}`;
    for (const path of ['/history', '/comments']) {
      const answer = await fetch(`${s.running.url}/api/v1${at}${path}`, { headers: { authorization: `Bearer ${link.secret}` } });
      expect([answer.status, ((await answer.json()) as { error: { code: string } }).error.code]).toEqual([401, 'notSignedIn']);
    }
  });
});

describe('notifications', () => {
  it('say which link it was to people of the base', async () => {
    const ben = s.people.get('ben') as Id<'user'>;
    await s.must('ada', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${s.assignee}`, { field: { default: { is: 'value', value: ben } } });
    const { body: { record } } = await s.create(link.secret, { [s.name]: 'Leaking tap' });
    const { records } = await s.must('ben', 'GET', '/me/inbox');
    expect(records[0]).toMatchObject({ recordId: record.id, entries: [{ reason: 'assigned', by: null, link: 'Summer helpers' }] });
    await s.drop(link.secret, record.id);
  });
});

describe('automations', () => {
  it('start with what was created and changed by link', async () => {
    const all = [await s.automation({ type: 'recordCreated', tableId: s.tasks }, [log('created')]), await s.automation({ type: 'recordUpdated', tableId: s.tasks, viewId: null, fieldIds: [s.name] }, [log('changed')])];
    const { body: { record } } = await s.create(link.secret, { [s.name]: 'Window' });
    await s.write(link.secret, record.id, { [s.name]: 'Windows' });
    await s.settled();
    expect((await s.column(s.log, s.entry)).sort()).toEqual(['changed Windows', 'created Window']);
    for (const id of all) await s.must('ada', 'DELETE', `${s.inBase}/automations/${id}`);
  });
  it('send only half of the emails of a day because of strangers, whichever way they came', async () => {
    await s.must('ada', 'PUT', '/mail-server', { host: '127.0.0.1', port: mails.port, encryption: 'none', user: 'sender', password: 'invented-Words-17', sender: { address: 'tables@example.com', name: 'Tables' } });
    await s.must('ada', 'PATCH', '/settings', { mailsPerDay: 4 });
    const id = await s.automation({ type: 'recordUpdated', tableId: s.tasks, viewId: null, fieldIds: [s.name] }, [mailStep()]);
    for (const name of ['One', 'Two', 'Three']) await s.write(link.secret, s.roof, { [s.name]: name });
    await s.settled();
    const runs = (await s.runs()).filter((run) => run.automationId === id);
    expect(runs.map(({ status }) => status).sort()).toEqual(['failed', 'succeeded', 'succeeded']);
    expect(JSON.stringify(await s.run(runs.find(({ status }) => status === 'failed')!.id))).toContain('What people without an account send by link may cause 2 emails in a day');
    await s.change(s.roof, { [s.name]: 'Roof' });
    await s.settled();
    expect((await s.runs()).filter((run) => run.automationId === id && run.status === 'succeeded')).toHaveLength(3);
    await s.must('ada', 'DELETE', `${s.inBase}/automations/${id}`);
  });
});

describe('behind a sync', () => {
  it('a change stays one of a stranger, without the name of the link, also in a record that comes into the copy later', async () => {
    const clients = (await s.must('ada', 'POST', `/workspaces/${s.workspaceId}/bases`, { name: 'Clients', timeZone: 'UTC' })).id;
    const quiet = async () => { await s.settled(); await s.running.parts.syncs.quiet(); };
    const day = await s.field(s.tasks, 'Day', 'date', { format: 'iso' });
    const made = await s.must('ada', 'POST', `/bases/${clients}/syncs`, { sourceTableId: s.tasks, fields: [{ fieldId: s.name, goesBack: false }], conditions: { match: 'any', items: [{ fieldId: day, operator: 'isEmpty' }, { fieldId: day, operator: 'is', value: { mode: 'today', timeZone: 'UTC' } }] } });
    await quiet();
    const last = () => JSON.parse(String(s.db.prepare('SELECT cause FROM events WHERE table_id = ? ORDER BY seq DESC LIMIT 1').get(made.tableId)?.['cause']));
    await s.write(link.secret, s.roof, { [s.name]: 'Synced' });
    await quiet();
    expect(last()).toMatchObject({ via: 'sync', userId: null, byStranger: true });
    expect(last()).not.toHaveProperty('viewLinkId');
    await s.change(s.door, { [day]: new Date(s.clock.ms + DAY).toISOString().slice(0, 10) });
    await quiet();
    await s.write(link.secret, s.door, { [s.name]: 'Later' });
    await quiet();
    s.clock.ms += DAY;
    s.running.parts.syncs.tick();
    await quiet();
    expect(last()).toMatchObject({ byStranger: true });
  });
});
