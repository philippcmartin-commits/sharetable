import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { AutomationDraft, DraftStep, Id, Step } from '@sharetable/shared';
import { create, from, say, script, step } from '../automations/running.ts';
import { office, refused } from './office.ts';
import type { Office } from './office.ts';

const CODE = "output.set('n', input.config().n)";
const WORDS = /needs the right “Scripts”/;
/** Ada owns the base and has written a script. Dana builds automations and has no right to write scripts. */
async function studio() {
  const o = await office();
  await o.person('dana', 'creator', { builds: true });
  await o.must('ada', 'POST', `${o.inBase}/secrets`, { name: 'API_KEY', value: 'invented-value', sharing: { with: 'everybody' } });
  const theirs = script(CODE, { inputs: { n: from('trigger', 'id') }, secretNames: ['API_KEY'], outputs: [{ name: 'n', type: 'string' }] });
  const other = create(o.log, { [o.entry]: say('x') });
  const draft = (...steps: DraftStep[]): AutomationDraft => ({ trigger: { type: 'recordCreated', tableId: o.tasks }, steps });
  const { id } = await o.must('ada', 'POST', o.all, { name: 'With a script', draft: draft(theirs, other) }) as { id: Id<'automation'> };
  return { o, id, theirs, other, draft, save: (one: AutomationDraft, who = 'dana') => o.send(who, 'PATCH', `${o.all}/${id}`, { draft: one }) };
}
const inLoop = (...steps: Step[]): Step => step({ type: 'repeat', items: from('trigger', 'cells'), steps });
const inBranch = (...steps: Step[]): Step => step({ type: 'conditional', branches: [{ name: '', description: '', when: null, steps }] });
/** The draft is still the one Ada made. */
async function untouched(o: Office, id: Id<'automation'>, revision = 1): Promise<void> {
  expect(await o.read(id)).toMatchObject({ revision, draft: { steps: [{ code: CODE }, {}] } });
}

it('nobody without the right brings a new script into a draft, however deep and by whatever way', async () => {
  const { o, id, theirs, other, draft, save } = await studio();
  const fresh = script(CODE);
  for (const steps of [[fresh], [{ id: newId('step'), type: 'runScript' } as DraftStep], [inLoop(fresh)], [inBranch(other, inBranch(fresh))], [inBranch(inLoop(fresh))]]) {
    await refused(o.send('dana', 'POST', o.all, { name: 'New', draft: draft(...steps) }), 'notAllowed', WORDS);
    await refused(save(draft(theirs, other, ...steps)), 'notAllowed', WORDS);
  }
  // The same script under a new ID, and a copy of the whole automation.
  await refused(save(draft(theirs, { ...theirs, id: newId('step') })), 'notAllowed', WORDS);
  await refused(o.send('dana', 'POST', o.all, { name: 'Copy', draft: draft(theirs, other) }), 'notAllowed', WORDS);
  // The ID of the script in an automation of their own.
  const own = await o.must('dana', 'POST', o.all, { name: 'Own', draft: draft(other) });
  await refused(o.send('dana', 'PATCH', `${o.all}/${own.id}`, { draft: draft(theirs) }), 'notAllowed', WORDS);
  // Another step becomes a script.
  await refused(save(draft(theirs, { ...fresh, id: other.id })), 'notAllowed', WORDS);
  expect(await o.must('ada', 'GET', o.all)).toMatchObject({ automations: [{ name: 'With a script' }, { name: 'Own' }] });
  await untouched(o, id);
});

it('nor changes anything about one', async () => {
  const { o, id, theirs, other, draft, save } = await studio();
  const changes: object[] = [
    { code: `${CODE};` }, { inputs: {} }, { inputs: { n: say('x') } }, { inputs: { m: theirs.inputs['n'] } }, { secretNames: [] }, { secretNames: ['API_KEY', 'Other'] }, { outputs: [] },
    { outputs: [{ name: 'n', type: 'number' }] }, { code: null }, { somethingNew: 1 },
  ];
  for (const change of changes) await refused(save(draft({ ...theirs, ...change } as DraftStep, other)), 'notAllowed', WORDS);
  // Hidden behind the unchanged one with the same ID.
  await refused(save(draft(theirs, { ...theirs, code: 'other()' }, other)), 'notAllowed', WORDS);
  await refused(save(draft({ ...theirs, code: 'other()' }, theirs)), 'notAllowed', WORDS);
  await untouched(o, id);
  const { body } = await save(draft({ ...theirs, code: 'let secretWord' }, other));
  expect(body.error).toMatchObject({ path: ['draft', theirs.id] });
  expect(JSON.stringify(body)).not.toContain('secretWord');
});

it('but they move, describe, publish and switch it, change the other steps, and delete it', async () => {
  const { o, id, theirs, other, draft, save } = await studio();
  // The first time somebody has to publish it who may use its secret.
  await refused(o.send('dana', 'POST', `${o.all}/${id}/publish`, { andSwitchOn: true }), 'notAllowed', /the secret “API_KEY”, which is not shared with you/);
  await o.must('ada', 'POST', `${o.all}/${id}/publish`, {});
  // The order of settings in the request says nothing.
  const turned = Object.fromEntries(Object.entries({ ...theirs, description: 'What it does' }).reverse()) as Step;
  for (const steps of [[other, turned], [{ ...other, description: 'Mine' }, inLoop(theirs)], [theirs, other], [inBranch(theirs)], [theirs, other]]) expect((await save(draft(...steps as Step[]))).status).toBe(200);
  await o.must('dana', 'PATCH', `${o.all}/${id}`, { name: 'Renamed' });
  await o.must('dana', 'POST', `${o.all}/${id}/order`, { before: null, section: 'S' });
  await o.must('dana', 'POST', `${o.all}/${id}/publish`, { andSwitchOn: true });
  await o.must('dana', 'POST', `${o.all}/${id}/state`, { on: false });
  // Testing runs it with values that they choose. The other steps are theirs to test.
  const recordId = await o.add(o.tasks, { [o.name]: 'House' });
  for (const more of [{}, { stepId: theirs.id }]) await refused(o.send('dana', 'POST', `${o.all}/${id}/test`, { recordId, ...more }), 'notAllowed', /not shared with you/);
  await o.must('dana', 'POST', `${o.all}/${id}/test`, { recordId, stepId: other.id });
  await o.settled();
  await o.must('dana', 'DELETE', `${o.all}/${id}`);
  await o.must('dana', 'POST', `${o.inBase}/trash/restore`, { id });
  expect((await o.read(id)).draft.steps[0]).toEqual(theirs);
  expect((await save(draft(other))).status).toBe(200);
  // Gone is gone: what counts is the draft that is stored.
  await refused(save(draft(theirs, other)), 'notAllowed', WORDS);
});

it('what counts is this base and this moment, and a role can have the right too', async () => {
  const { o, id, theirs, other, draft, save } = await studio();
  const changed = draft({ ...theirs, code: 'return 1' }, other);
  const cleo = await o.person('cleo', 'creator', { builds: true, scripts: true });
  expect((await save(changed, 'cleo')).status).toBe(200);
  const elsewhere = await o.must('ada', 'POST', `/workspaces/${o.workspaceId}/bases`, { name: 'Elsewhere', timeZone: 'UTC' });
  const people = (await o.must('ada', 'GET', `${o.inBase}/access`)).permissions as { id: string; principal: { id: string }; permission: string }[];
  const theRight = people.find((one) => one.principal.id === cleo && one.permission === 'script.edit');
  await o.must('ada', 'DELETE', `${o.inBase}/permissions/${theRight?.id}`);
  await o.must('ada', 'PUT', `/bases/${elsewhere.id}/access`, { principal: { type: 'user', id: cleo }, scope: { level: 'base', id: elsewhere.id }, role: 'owner' });
  await o.signIn('cleo');
  await refused(save(draft(theirs, other), 'cleo'), 'notAllowed', WORDS);

  const permissions = ['record.read', 'automation.edit', 'script.edit'];
  const role = (await o.must('ada', 'POST', '/roles', { name: 'Script author', rank: 50, permissions })).id;
  await o.person('emil', role);
  expect((await save(draft(theirs, other), 'emil')).status).toBe(200);
  // Only this right, without the one for automations, opens no automation.
  await o.person('fay', 'viewer', { scripts: true });
  await refused(o.send('fay', 'GET', `${o.all}/${id}`), 'notAllowed');
  await refused(save(draft(theirs, other), 'fay'), 'notAllowed');
});

it('a token writes no scripts, also with an Owner behind it', async () => {
  const { o, id, theirs, other, draft } = await studio();
  const dana = o.running.parts.accounts.data.users.list().find((one) => one.name === 'dana')?.id;
  await o.must('ada', 'PUT', `${o.inBase}/permissions`, { principal: { type: 'user', id: dana }, scope: { level: 'base', id: o.base }, permission: 'token.create' });
  await o.signIn('dana');
  const withToken = async (who: string, method: string, path: string, body?: unknown) => {
    const { secret } = await o.must(who, 'POST', '/me/tokens', { name: 'T', canWrite: true, baseIds: [o.base] });
    const answer = await fetch(`${o.running.url}/api/v1${path}`, { method, headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: body === undefined ? null : JSON.stringify(body) });
    return { status: answer.status, code: ((await answer.json()) as { error?: { code: string } }).error?.code };
  };
  const changed = { draft: draft({ ...theirs, code: 'return 1' }, other) };
  expect(await withToken('dana', 'PATCH', `${o.all}/${id}`, changed)).toEqual({ status: 403, code: 'notAllowed' });
  expect(await withToken('dana', 'POST', o.all, { name: 'New', ...changed })).toEqual({ status: 403, code: 'notAllowed' });
  expect(await withToken('ada', 'PATCH', `${o.all}/${id}`, changed)).toEqual({ status: 403, code: 'notAllowed' });
  await untouched(o, id);
  expect(await withToken('ada', 'PATCH', `${o.all}/${id}`, { name: 'Another name' })).toMatchObject({ status: 200 });
  // Secrets are for people only, also with the token of an Owner.
  for (const [method, path, body] of [['GET', 'secrets'], ['POST', 'secrets', { name: 'B', value: 'invented-value' }], ['GET', 'allowed-addresses']] as const)
    expect(await withToken('ada', method, `${o.inBase}/${path}`, body)).toEqual({ status: 403, code: 'notAllowed' });
});
