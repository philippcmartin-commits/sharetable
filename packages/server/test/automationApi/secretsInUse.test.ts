import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { refused } from './office.ts';
import { chosen, code, group, list, maker, NOT_SHARED, secretsOf, studio } from './secretStudio.ts';

it('allowing it for a draft says nothing about another script that runs', async () => {
  const { o, id, draft, theirs, secret, runs, save } = await studio({ with: 'everybody' });
  await save(draft({ ...theirs, code: `${code} 1;` }));
  await o.must('ben', 'POST', `${secretsOf(o)}/${secret}/stop`, { automationId: id });
  expect(await runs()).toEqual(['failed', expect.stringMatching(/may not use the secret “KEY”/)]);
  const { revision } = await o.read(id);
  await o.must('cleo', 'POST', `${secretsOf(o)}/${secret}/allow`, { automations: [{ id, revision }] });
  expect((await list(o, 'ben'))[0]?.usedBy).toMatchObject([{ allowed: 'draft' }]);
  expect((await runs())[0]).toBe('failed');
});

it('narrowed while it is in use: that goes on until somebody changes it, the list shows it, and stopping ends it', async () => {
  const { o, id, cleo, theirs, draft, other, share, save, secret, runs } = await studio({ with: 'everybody' });
  const changed = { ...theirs, code: `${code} 2;` };
  expect((await save(draft(changed, other))).status).toBe(200);
  await o.must('cleo', 'POST', `${o.all}/${id}/publish`, {});
  await o.must('ada', 'PUT', `${secretsOf(o)}/${secret}/sharing`, maker);
  expect((await list(o, 'ben'))[0]).toMatchObject({ sharedWith: 'maker', usedBy: [{ allowedBy: { id: cleo }, isStillShared: false, allowed: 'all' }] });
  expect(await runs()).toEqual(['succeeded', null]);
  await refused(save(draft(theirs, other)), 'notAllowed', NOT_SHARED);
  // Also where it waits in the trash and could come back.
  await o.must('ada', 'DELETE', `${o.all}/${id}`);
  await o.must('ada', 'POST', `${secretsOf(o)}/${secret}/stop`, { automationId: null });
  await o.must('ada', 'POST', `${o.inBase}/trash/restore`, { id });
  await o.must('ada', 'POST', `${o.all}/${id}/state`, { on: true });
  expect(await runs()).toEqual(['failed', expect.stringMatching(/may not use the secret “KEY”/)]);
  expect(await o.read(id)).toMatchObject({ liveProblems: 1 });
  expect((await list(o, 'ben'))[0]?.usedBy).toMatchObject([{ allowed: 'none' }]);
  // What Ben stands for himself is not touched by that.
  await o.must('ben', 'POST', `${secretsOf(o)}/${secret}/allow`, { automations: [{ id, revision: (await o.read(id)).revision }] });
  await o.must('ada', 'POST', `${secretsOf(o)}/${secret}/stop`, { automationId: null });
  expect(await runs()).toEqual(['succeeded', null]);
  expect((await share(chosen([cleo]))).status).toBe(200);
});

it('leaving a group ends the use, and only somebody who may use the secret brings others into it', async () => {
  // Groups are only shown to people who manage the access, as everywhere.
  const { o, cleo, dora, id, share, save, draft, theirs } = await studio(maker, 'owner');
  const all = await group(o, cleo);
  await o.signIn('cleo');
  expect((await share(chosen([], [all]))).status).toBe(200);
  await refused(o.send('ada', 'PATCH', `/groups/${all}`, { add: [dora] }), 'notAllowed', /secret for scripts is shared with this group/);
  expect((await save(draft({ ...theirs, code: '1' }))).status).toBe(200);
  await o.must('ada', 'PATCH', `/groups/${all}`, { remove: [cleo] });
  await o.signIn('cleo');
  await refused(save(draft({ ...theirs, code: '2' })), 'notAllowed', NOT_SHARED);
  // Without the secret the group is free again.
  await o.must('ada', 'PUT', `${secretsOf(o)}/${(await list(o, 'ada'))[0]?.id}/sharing`, maker);
  await o.must('ada', 'PATCH', `/groups/${all}`, { add: [dora] });
  expect((await o.read(id)).lockedScripts).toEqual([theirs.id]);
});

it('an account that is removed: its secret works on for what runs, and only the access manager sees it', async () => {
  const { o, ben, secret, runs, id, cleo } = await studio();
  await o.must('ada', 'DELETE', `/users/${ben}`);
  expect(await runs()).toEqual(['succeeded', null]);
  expect(await list(o, 'cleo')).toEqual([]);
  expect((await list(o, 'ada'))[0]).toMatchObject({ id: secret, mayUse: false, mayChange: 'narrow', usedBy: [{ id, allowedBy: null, isStillShared: false }] });
  await o.must('ada', 'PUT', `${secretsOf(o)}/${secret}`, { value: 'a-new-value' });
  expect(await o.column(o.log, o.entry)).toContain('12');
  expect((await runs())[0]).toBe('succeeded');
  expect(await o.column(o.log, o.entry)).toContain('11');
  await o.must('ada', 'DELETE', `${secretsOf(o)}/${secret}`);
  // Somebody else's secret under the same name is another one.
  await o.must('cleo', 'POST', secretsOf(o), { name: 'KEY', value: 'value-of-cleo', sharing: chosen([cleo]) });
  expect(await runs()).toEqual(['failed', expect.stringMatching(/may not use the secret “KEY”/)]);
});

it('a test runs with what the tester may use when it starts', async () => {
  const { o, id, cleo, secret, share } = await studio();
  await share(chosen([cleo]));
  const recordId = await o.add(o.tasks, { [o.name]: 'House' });
  await o.settled();
  await o.must('cleo', 'POST', `${o.all}/${id}/test`, { recordId });
  await o.settled();
  expect((await o.runs())[0]).toMatchObject({ status: 'succeeded' });
  // The share goes while the test still waits.
  o.db.exec("CREATE TRIGGER late AFTER INSERT ON runs BEGIN DELETE FROM secret_shares; END");
  await o.must('cleo', 'POST', `${o.all}/${id}/test`, { recordId });
  await o.settled();
  o.db.exec('DROP TRIGGER late');
  const [run] = await o.runs();
  expect((await o.run(run!.id)).steps[0]?.error).toMatch(/not shared any more with the person who tests/);
  expect((await list(o, 'ben'))[0]?.id).toBe(secret);
});

it('the trash gives nothing: what comes back has what it had', async () => {
  const { o, id, draft, theirs, save, runs } = await studio();
  await o.must('dora', 'DELETE', `${o.all}/${id}`);
  await o.must('dora', 'POST', `${o.inBase}/trash/restore`, { id });
  await refused(save(draft({ ...theirs, code: '1' }), 'dora'), 'notAllowed', NOT_SHARED);
  await refused(o.send('dora', 'POST', `${o.all}/${id}/test`, { recordId: await o.add(o.tasks, {}) }), 'notAllowed', NOT_SHARED);
  await o.must('dora', 'POST', `${o.all}/${id}/state`, { on: true });
  expect(await runs()).toEqual(['succeeded', null]);
});

it('people and groups are chosen among those of the base, and the audit log has who, never the name or the value', async () => {
  const { o, cleo, share, secret, id } = await studio();
  const stranger = await o.person('sven', null);
  for (const wrong of [chosen([stranger]), chosen([newId('user')]), chosen([], [newId('group')])]) await refused(share(wrong), 'invalidValue', /people and groups that you find in this base/);
  await refused(share(chosen([])), 'invalidRequest');
  await o.must('ben', 'PUT', `${secretsOf(o)}/${secret}/sharing`, chosen([cleo]));
  // Whoever leaves the base may stay chosen, and gets nothing from it.
  await o.must('ben', 'POST', `${secretsOf(o)}/${secret}/stop`, { automationId: id });
  await o.must('ben', 'POST', `${secretsOf(o)}/${secret}/allow`, { automations: [{ id, revision: 1 }] });
  const rows = o.db.prepare("SELECT action, target_id, details FROM audit_log WHERE action IN ('shareSecret', 'stopSecret', 'allowSecret') ORDER BY seq").all().map((row) => ({ ...row, details: JSON.parse(String(row['details'])) }));
  const done = rows.filter(({ details }) => details.result === 'done');
  expect(done).toMatchObject([
    { action: 'shareSecret', target_id: secret, details: { sharing: chosen([cleo]) } }, { action: 'stopSecret', target_id: secret, details: { automations: [id] } }, { action: 'allowSecret', target_id: secret, details: { automations: [id] } },
  ]);
  const everything = JSON.stringify(o.db.prepare('SELECT * FROM audit_log').all());
  for (const word of ['KEY', 'twelve-chars']) expect(everything).not.toContain(word);
});
