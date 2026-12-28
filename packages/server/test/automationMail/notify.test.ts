import { newId } from '@sharetable/shared';
import type { AutomationMessage, Expression, Id } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { cell, join, noticeStep, say, studio } from './studio.ts';
import type { Studio } from './studio.ts';

const inbox = async ({ office }: Studio, who: string): Promise<{ messages: AutomationMessage[]; unread: number }> => office.must(who, 'GET', '/me/inbox');
const texts = async (s: Studio, who: string) => (await inbox(s, who)).messages.map(({ text }) => text);
const RECORD = { k: 'ref', from: 'trigger', path: ['id'] } satisfies Expression;

describe('people who are notified by an automation', () => {
  it('are named, in a group or in a field, each told once, with a link to the record', async () => {
    const s = await studio();
    const { office } = s;
    const [ben, cleo, dan] = [await office.person('ben', 'editor'), await office.person('cleo', 'viewer'), await office.person('dan', 'editor')];
    const { id: group } = await office.must('ada', 'POST', '/groups', { name: 'Painters' });
    await office.must('ada', 'PATCH', `/groups/${group}`, { add: [cleo, ben] });
    const { id: people } = await office.must('ada', 'POST', `${office.inBase}/tables/${office.tasks}/fields`, { name: 'Team', type: 'multiUser', options: {} });
    for (const who of ['ada', 'ben', 'cleo', 'dan']) await office.signIn(who);
    await s.makes(noticeStep({ userIds: [ben], groupIds: [group], people: cell(people), text: join('Look at ', cell(office.name)), recordId: RECORD }));
    const { run, recordId } = await s.start({ [office.name]: 'Door', [people]: [dan, ben] });
    expect(run.steps[0]).toMatchObject({ status: 'succeeded', output: { sent: true, count: 3, leftOut: [], people: [{ name: 'ben' }, { name: 'cleo' }, { name: 'dan' }] } });
    for (const who of ['ben', 'cleo', 'dan']) {
      expect(await inbox(s, who), who).toMatchObject({ messages: [{ text: 'Look at Door', unread: true, record: { recordId, tableId: office.tasks, name: 'Door' } }] });
    }
    expect((await inbox(s, 'ada')).messages).toEqual([]);
    // Cleo stands in no field, so she has the message and the news of her role. The others were also given the task.
    expect((await inbox(s, 'cleo')).unread).toBe(2);
    const [message] = (await inbox(s, 'cleo')).messages;
    await office.must('cleo', 'POST', '/me/inbox/read', { messages: [message!.id] });
    expect(await inbox(s, 'cleo')).toMatchObject({ unread: 1, messages: [{ unread: false }], access: [{ unread: true }] });
    expect(await inbox(s, 'dan')).toMatchObject({ messages: [{ unread: true }] });
  });

  it('are only those who may open the base', async () => {
    const s = await studio();
    const stranger = await s.office.person('zoe', null);
    await s.makes(noticeStep({ userIds: [stranger] }));
    const { run } = await s.start({});
    expect(run.steps[0]).toMatchObject({ status: 'succeeded', output: { sent: false, count: 0, people: [], leftOut: [{ name: 'zoe' }] } });
    expect(await inbox(s, 'zoe')).toMatchObject({ unread: 0, messages: [] });
  });

  it('read only what they may see, asked again each time', async () => {
    const s = await studio();
    const { office } = s;
    const ben = await office.person('ben', 'editor');
    await s.makes(noticeStep({ userIds: [ben], text: join('Task ', cell(office.name), ' note ', cell(office.notes)), recordId: RECORD }));
    await s.start({ [office.name]: 'Door', [office.notes]: 'secret price' });
    expect(await texts(s, 'ben')).toEqual(['Task Door note secret price']);
    await office.must('ada', 'PUT', `${office.inBase}/field-rules`, { principal: { type: 'user', id: ben }, fieldId: office.notes, access: 'hidden' });
    await office.signIn('ben');
    expect(await texts(s, 'ben')).toEqual(['Task Door note …']);
  });

  it('see no word of a record that is hidden from them, not even its name', async () => {
    const s = await studio();
    const { office } = s;
    const ben = await office.person('ben', 'editor');
    await s.makes(noticeStep({ userIds: [ben], text: join('Task ', cell(office.name), ' ', RECORD), recordId: RECORD }));
    await office.must('ada', 'PUT', `${office.inBase}/record-rules`, { principal: { type: 'user', id: ben }, tableId: office.tasks, records: { match: 'all', items: [{ fieldId: office.notes, operator: 'is', value: 'open' }] } });
    await office.signIn('ben');
    const { recordId } = await s.start({ [office.name]: 'Door' });
    const [message] = (await inbox(s, 'ben')).messages;
    expect(message).toMatchObject({ text: 'Task … …', record: null });
    expect(JSON.stringify(message)).not.toContain(recordId);
    await office.change(recordId, { [office.notes]: 'open' });
    expect((await inbox(s, 'ben')).messages).toMatchObject([{ text: `Task Door ${recordId}`, record: { recordId } }]);
  });

  it('are no longer told once they lost the base', async () => {
    const s = await studio();
    const { office } = s;
    const ben = await office.person('ben', 'editor');
    await s.makes(noticeStep({ userIds: [ben], text: cell(office.name) }));
    await s.start({ [office.name]: 'Door' });
    const { roles } = await office.must('ada', 'GET', `${office.inBase}/access`);
    const grant = roles.find((one: { principal: { id: string } }) => one.principal.id === ben);
    await office.must('ada', 'DELETE', `${office.inBase}/access/${grant.id}`);
    await office.signIn('ben');
    expect(await inbox(s, 'ben')).toMatchObject({ unread: 0, messages: [] });
  });

  it('can turn it off, and nobody who builds automations learns that', async () => {
    const s = await studio();
    const { office } = s;
    const ben = await office.person('ben', 'editor');
    await s.makes(noticeStep({ userIds: [ben] }));
    await office.must('ben', 'PATCH', '/me/notifications', { general: 'off' });
    const { run } = await s.start({});
    expect(run.steps[0]).toMatchObject({ output: { count: 1, leftOut: [] } });
    expect((await inbox(s, 'ben')).messages).toEqual([]);
  });

  it('get a mail as they have chosen, with the text only if an admin allows it', async () => {
    const s = await studio();
    const { office } = s;
    const [ben] = [await office.person('ben', 'editor'), await office.person('cleo', 'editor')];
    await office.must('ben', 'PATCH', '/me/notifications', { email: 'atOnce' });
    await s.makes(noticeStep({ userIds: [ben], text: join('Task ', cell(office.name)), recordId: RECORD }));
    office.clock.ms += 1000;
    const { recordId } = await s.start({ [office.name]: 'Door' });
    expect(s.fake.taken).toEqual([]);
    office.clock.ms += 6 * 60_000;
    await s.round();
    expect(s.fake.taken).toMatchObject([{ to: 'ben@example.com', subject: 'An automation has a message for you' }]);
    expect(s.fake.taken[0]?.text).not.toContain('Door');
    expect(s.fake.taken[0]?.text).toContain(`/${office.base}/${office.tasks}/${recordId}`);
    office.clock.ms += 6 * 60_000;
    await s.round();
    expect(s.fake.taken).toHaveLength(1);
  });

  it('a test tells nobody and shows who it would be', async () => {
    const s = await studio();
    const { office } = s;
    const ben = await office.person('ben', 'editor');
    const { id } = await office.must('ada', 'POST', office.all, { name: 'A', draft: { trigger: s.created, steps: [noticeStep({ userIds: [ben] })] } });
    const recordId = await office.add(office.tasks, {});
    const { runId } = await office.must('ada', 'POST', `${office.all}/${id}/test`, { recordId, stepId: null });
    await office.settled();
    expect((await office.run(runId)).steps[0]).toMatchObject({ output: { sent: false, count: 1, people: [{ name: 'ben' }] } });
    expect((await inbox(s, 'ben')).messages).toEqual([]);
  });

  it('has a limit for one automation', async () => {
    const s = await studio();
    await s.settings({ noticesPerAutomationPerHour: 1 });
    const ben = await s.office.person('ben', 'editor');
    await s.makes(noticeStep({ userIds: [ben] }));
    await s.start({});
    expect((await s.start({})).run).toMatchObject({ status: 'failed', steps: [{ error: expect.stringContaining('may notify 1 people in an hour') }] });
    expect(await texts(s, 'ben')).toHaveLength(1);
  });

  it('nobody can choose a stranger by an ID', async () => {
    const s = await studio();
    const { office } = s;
    await office.person('ben', 'editor', { builds: true });
    const zoe = await office.person('zoe', null);
    const ask = async (userId: Id<'user'>) => {
      const { id } = await office.must('ben', 'POST', office.all, { name: 'A', draft: { trigger: s.created, steps: [noticeStep({ userIds: [userId], text: say('x') })] } });
      return (await office.read(id, 'ben')).problems;
    };
    const [one, other] = [await ask(zoe), await ask(newId('user'))];
    expect(one).toMatchObject([{ path: ['people'] }]);
    expect(one[0]?.message).toBe(other[0]?.message);
  });
});
