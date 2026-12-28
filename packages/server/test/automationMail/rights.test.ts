import { describe, expect, it } from 'vitest';
import { refused } from '../automationApi/office.ts';
import { removeOldMails } from '../../src/data/mail/outbox.ts';
import { cell, mailStep, noticeStep, say, studio } from './studio.ts';

describe('who may let an automation send emails', () => {
  it('needs a right of its own to add, change and publish one, and none to move it around', async () => {
    const s = await studio();
    const { office } = s;
    await office.person('ben', 'editor', { builds: true });
    const step = mailStep();
    const [made, ownMade] = [await office.must('ada', 'POST', office.all, { name: 'A', draft: { trigger: s.created, steps: [step] } }), await office.must('ben', 'POST', office.all, { name: 'B' })];
    const words = /needs the right “Send emails”/;
    await refused(office.send('ben', 'POST', office.all, { name: 'C', draft: { trigger: s.created, steps: [step] } }), 'notAllowed', words);
    await refused(office.send('ben', 'PATCH', `${office.all}/${ownMade.id}`, { draft: { trigger: s.created, steps: [step] } }), 'notAllowed', words);
    const inside = { id: 'stp00000000000001', description: '', type: 'repeat', items: cell(office.name), steps: [mailStep()] };
    await refused(office.send('ben', 'PATCH', `${office.all}/${made.id}`, { draft: { trigger: s.created, steps: [step, inside] } }), 'notAllowed', words);
    await refused(office.send('ben', 'PATCH', `${office.all}/${made.id}`, { draft: { trigger: s.created, steps: [{ ...step, to: say('spy@example.com') }] } }), 'notAllowed', words);
    await office.must('ben', 'PATCH', `${office.all}/${made.id}`, { draft: { trigger: s.created, steps: [noticeStep({ people: cell(office.name) }), { ...step, description: 'Mine' }] } });
    await office.must('ben', 'PATCH', `${office.all}/${made.id}`, { draft: { trigger: s.created, steps: [step] } });
    await refused(office.send('ben', 'POST', `${office.all}/${made.id}/publish`, { andSwitchOn: true }), 'notAllowed', words);
  });

  it('ends its emails when whoever published it loses the right or the account', async () => {
    const s = await studio();
    const { office } = s;
    const ben = await office.person('ben', 'editor', { builds: true });
    const grant = await s.allow(ben, 'mail.send');
    await office.signIn('ben');
    const { id } = await office.must('ben', 'POST', office.all, { name: 'A', draft: { trigger: s.created, steps: [mailStep()] } });
    await office.must('ben', 'POST', `${office.all}/${id}/publish`, { andSwitchOn: true });
    expect((await s.start({})).run.status).toBe('succeeded');
    await office.must('ada', 'DELETE', `${office.inBase}/permissions/${grant.id}`);
    expect((await s.start({})).run).toMatchObject({ status: 'failed', steps: [{ error: expect.stringContaining('may not send emails any more') }] });
    expect(s.fake.taken).toHaveLength(1);
    await office.must('ada', 'POST', `${office.all}/${id}/publish`, { andSwitchOn: false });
    expect((await s.start({})).run.status).toBe('succeeded');
  });

  it('is never a token, whoever made it', async () => {
    const s = await studio();
    const { office } = s;
    const { id } = await office.must('ada', 'POST', office.all, { name: 'A', draft: { trigger: s.created, steps: [mailStep()] } });
    const { secret } = await office.must('ada', 'POST', '/me/tokens', { name: 'T', canWrite: true, canWriteScripts: true, baseIds: [office.base] });
    const reply = await fetch(`${office.running.url}/api/v1${office.all}/${id}/publish`, { method: 'POST', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: JSON.stringify({ andSwitchOn: true }) });
    expect(reply.status).toBe(403);
    expect(await reply.text()).toContain('Send emails');
  });
});

describe('a test of an email', () => {
  it('sends nothing and shows it, and goes to nobody but whoever asks', async () => {
    const s = await studio();
    const { office } = s;
    const step = mailStep({ to: say('kim@example.com'), cc: say('lee@example.com'), subject: cell(office.name), text: say('*Hi*') });
    const { id } = await office.must('ada', 'POST', office.all, { name: 'A', draft: { trigger: s.created, steps: [step] } });
    const recordId = await office.add(office.tasks, { [office.name]: 'Door' });
    const { runId } = await office.must('ada', 'POST', `${office.all}/${id}/test`, { recordId, stepId: null });
    await office.settled();
    await s.round();
    expect(s.fake.taken).toEqual([]);
    expect((await office.run(runId)).steps[0]).toMatchObject({ status: 'succeeded', output: { sent: false, subject: 'Door', to: [{ address: 'kim@example.com' }], body: [{ as: 'text' }] } });

    await office.must('ada', 'POST', `${office.inBase}/runs/${runId}/mail`, { path: step.id });
    await s.round();
    expect(s.fake.taken.map(({ to, subject }) => [to, subject])).toEqual([[expect.stringMatching(/^ada@/), 'Door']]);
    expect(s.fake.taken[0]?.data).not.toMatch(/kim@|lee@/);
    expect((await office.run(runId)).steps[0]?.mails).toMatchObject([{ toMe: true, state: 'sent' }]);
    expect(office.db.prepare("SELECT count(*) AS count FROM audit_log WHERE action = 'mailToMe'").get()).toEqual({ count: 1 });

    await office.person('ben', 'editor', { builds: true });
    await refused(office.send('ben', 'POST', `${office.inBase}/runs/${runId}/mail`, { path: step.id }), 'notAllowed');
    office.clock.ms += 25 * 3_600_000;
    removeOldMails(office.db, office.clock.ms);
    await office.signIn('ada');
    await refused(office.send('ada', 'POST', `${office.inBase}/runs/${runId}/mail`, { path: step.id }), 'conflict');
  });
});
