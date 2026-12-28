import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { SecretSharing, Step } from '@sharetable/shared';
import { say, script } from '../automations/running.ts';
import { refused } from './office.ts';
import { chosen, code, group, list, maker, NOT_SHARED, secretsOf, studio } from './secretStudio.ts';

it('a new secret is only for whoever made it: nobody else sees it, except whoever manages the access', async () => {
  const { o, ben, secret, id } = await studio();
  expect(await list(o, 'ben')).toMatchObject([{ id: secret, sharedWith: 'maker', chosen: null, mayUse: true, mayChange: 'all', uses: 1, usedBy: [{ id, name: 'Of Ben', allowed: 'all', allowedBy: { id: ben }, isStillShared: true }] }]);
  for (const who of ['cleo', 'dora']) expect(await list(o, who)).toEqual([]);
  expect(await list(o, 'ada')).toMatchObject([{ id: secret, createdBy: { id: ben }, mayUse: false, mayChange: 'narrow', uses: 1, usedBy: [{ name: 'Of Ben' }] }]);
  // To the others it is as good as not there, but its name is taken.
  for (const [method, path, body] of [['PUT', '', { value: 'other-value' }], ['DELETE', ''], ['PUT', '/sharing', { with: 'everybody' }], ['POST', '/stop', { automationId: null }], ['POST', '/allow', { automations: [{ id, revision: 1 }] }]] as const) {
    await refused(o.send('cleo', method, `${secretsOf(o)}/${secret}${path}`, body), 'notFound');
  }
  await refused(o.send('cleo', 'POST', secretsOf(o), { name: 'key', value: 'other-value' }), 'conflict', /already a secret with this name/);
});

it('three people who write scripts: who has no share reaches it by no way of saving, copying, testing or publishing', async () => {
  const { o, id, theirs, other, draft, save, secret, cleo, share } = await studio(maker);
  await share(chosen([cleo]));
  const loud = { ...theirs, code: `${code} console.log(1);` };
  // Dora changes the code, the outputs, or takes the secret out to put her own code in.
  for (const change of [loud, { ...theirs, outputs: [{ name: 'a', type: 'string' }] }, { ...theirs, inputs: { a: say('x') } }, { ...theirs, secretNames: [] }, { ...theirs, secretNames: [], code: '1' }]) await refused(save(draft(change as Step, other), 'dora'), 'notAllowed', NOT_SHARED);
  // A new script, a copy of the step, a copy of the automation, and the same ID in another automation.
  await refused(save(draft(theirs, other, script(code, { secretNames: ['KEY'] })), 'dora'), 'notAllowed', NOT_SHARED);
  await refused(save(draft(theirs, { ...theirs, id: newId('step') }), 'dora'), 'notAllowed', NOT_SHARED);
  await refused(o.send('dora', 'POST', o.all, { name: 'Copy', draft: draft(theirs, other) }), 'notAllowed', NOT_SHARED);
  const own = (await o.must('dora', 'POST', o.all, { name: 'Own', draft: draft(other) })).id;
  await refused(o.send('dora', 'PATCH', `${o.all}/${own}`, { draft: draft(theirs) }), 'notAllowed', NOT_SHARED);
  const recordId = await o.add(o.tasks, { [o.name]: 'House' });
  for (const more of [{}, { stepId: theirs.id }]) await refused(o.send('dora', 'POST', `${o.all}/${id}/test`, { recordId, ...more }), 'notAllowed', NOT_SHARED);
  expect(await o.read(id, 'dora')).toMatchObject({ revision: 1, problems: [], lockedScripts: [theirs.id] });
  // Cleo has a share. Dora can't publish what Cleo changed, but everything around it.
  expect((await save(draft(loud, other))).status).toBe(200);
  expect(await o.read(id, 'cleo')).toMatchObject({ lockedScripts: [] });
  await refused(o.send('dora', 'POST', `${o.all}/${id}/publish`, {}), 'notAllowed', NOT_SHARED);
  await o.must('cleo', 'POST', `${o.all}/${id}/publish`, {});
  expect((await save(draft(other, { ...loud, description: 'Words' }), 'dora')).status).toBe(200);
  await o.must('dora', 'POST', `${o.all}/${id}/publish`, {});
  // Taken out and brought back is a new script.
  expect((await save(draft(other), 'dora')).status).toBe(200);
  await refused(save(draft(other, loud), 'dora'), 'notAllowed', NOT_SHARED);
  expect(o.db.prepare('SELECT count(*) AS n FROM secret_uses WHERE secret_id = ? AND version IS NULL').get(secret)).toEqual({ n: 0 });
});

it('a script that names a secret before it is there gets nothing when somebody makes it', async () => {
  const { o, draft, cleo } = await studio();
  const { id } = await o.must('dora', 'POST', o.all, { name: 'Waits', draft: draft(script('1', { secretNames: ['LATER'] })) });
  const later = (await o.must('cleo', 'POST', secretsOf(o), { name: 'LATER', value: 'invented-value', sharing: { with: 'everybody' } })).id;
  expect(await list(o, 'cleo')).toMatchObject([{ name: 'LATER', createdBy: { id: cleo }, usedBy: [{ name: 'Waits', allowed: 'none', allowedBy: null }] }]);
  await refused(o.send('dora', 'POST', `${o.all}/${id}/publish`, {}), 'invalidValue', /may not use the secret “LATER” yet/);
  const allow = (revision: number, who = 'dora') => o.send(who, 'POST', `${secretsOf(o)}/${later}/allow`, { automations: [{ id, revision }] });
  // Only for what they have seen.
  await refused(allow(7), 'conflict');
  expect((await allow(1)).status).toBe(200);
  await o.must('dora', 'POST', `${o.all}/${id}/publish`, {});
  expect((await list(o, 'cleo'))[0]?.usedBy).toMatchObject([{ allowed: 'all', allowedBy: { name: 'dora' } }]);
});

it('whoever manages the access narrows, replaces, stops and deletes, and can neither use it nor give it to more people', async () => {
  const { o, id, cleo, dora, secret, share, theirs, draft, save } = await studio();
  const ada = o.running.parts.accounts.data.users.list().find(({ name }) => name === 'Ada')!.id;
  for (const more of [{ with: 'everybody' }, chosen([ada]), chosen([cleo])] as SecretSharing[]) await refused(share(more, 'ada'), 'notAllowed', /Only whoever made this secret/);
  await refused(save(draft({ ...theirs, code: '1' }), 'ada'), 'notAllowed', NOT_SHARED);
  await refused(o.send('ada', 'POST', `${o.all}/${id}/test`, { recordId: await o.add(o.tasks, {}) }), 'notAllowed', NOT_SHARED);
  await refused(o.send('ada', 'POST', `${secretsOf(o)}/${secret}/allow`, { automations: [{ id, revision: 1 }] }), 'notFound');
  const all = await group(o, cleo, dora);
  for (const who of ['cleo', 'dora']) await o.signIn(who);
  await o.must('ben', 'PUT', `${secretsOf(o)}/${secret}/sharing`, chosen([cleo, dora]));
  await refused(share(chosen([cleo], [all]), 'ada'), 'notAllowed');
  expect((await share(chosen([cleo]), 'ada')).status).toBe(200);
  expect((await list(o, 'ada'))[0]).toMatchObject({ sharedWith: 'chosen', chosen: { users: [{ id: cleo, name: 'cleo' }], groups: [] } });
  await refused(share(chosen([cleo, dora]), 'ada'), 'notAllowed');
  // Cleo may use it, and that is all.
  expect((await list(o, 'cleo'))[0]).toMatchObject({ mayUse: true, mayChange: null, chosen: null });
  await refused(share({ with: 'everybody' }, 'cleo'), 'notAllowed');
  for (const [method, body] of [['PUT', { value: 'other-value' }], ['DELETE']] as const) await refused(o.send('cleo', method, `${secretsOf(o)}/${secret}`, body), 'notAllowed');
  await o.must('ada', 'PUT', `${secretsOf(o)}/${secret}`, { value: 'value-of-ada' });
  await refused(save(draft({ ...theirs, code: '1' }), 'ada'), 'notAllowed', NOT_SHARED);
  await o.must('ada', 'DELETE', `${secretsOf(o)}/${secret}`);
});

it('it gives nothing without the right to write scripts, and taking that away ends it at once', async () => {
  const { o, ben, cleo, id, draft, theirs, save, share, runs } = await studio();
  const viewer = await o.person('vera', 'editor', { builds: true });
  expect((await share(chosen([viewer, cleo]))).status).toBe(200);
  expect(await list(o, 'cleo')).toHaveLength(1);
  await refused(o.send('vera', 'GET', secretsOf(o)), 'notAllowed');
  await refused(save(draft({ ...theirs, code: '1' }), 'vera'), 'notAllowed');
  await refused(o.send('vera', 'POST', `${o.all}/${id}/test`, { recordId: await o.add(o.tasks, {}) }), 'notAllowed', NOT_SHARED);
  const take = async (userId: string): Promise<void> => {
    const { permissions } = await o.must('ada', 'GET', `${o.inBase}/access`);
    const right = (permissions as { id: string; principal: { id: string }; permission: string }[]).find((one) => one.principal.id === userId && one.permission === 'script.edit');
    await o.must('ada', 'DELETE', `${o.inBase}/permissions/${right?.id}`);
  };
  await take(cleo);
  await o.signIn('cleo');
  await refused(save(draft({ ...theirs, code: '1' }), 'cleo'), 'notAllowed');
  // Also for whoever made it. What they published goes on.
  await take(ben);
  await o.signIn('ben');
  await refused(save(draft({ ...theirs, code: '1' }), 'ben'), 'notAllowed');
  await refused(o.send('ben', 'GET', secretsOf(o)), 'notAllowed');
  expect(await runs()).toEqual(['succeeded', null]);
  expect((await list(o, 'ada'))[0]?.usedBy).toMatchObject([{ allowedBy: { id: ben }, isStillShared: false }]);
});

it('a token that writes scripts names only what its owner may use, and neither lists nor shares', async () => {
  const { o, id, cleo, dora, draft, other, secret, share } = await studio();
  await share(chosen([cleo]));
  await o.must('ada', 'PATCH', '/ai/settings', { isOn: true, groups: { automations: true, scripts: true } });
  for (const [who, userId] of [['cleo', cleo], ['dora', dora]] as const) {
    await o.must('ada', 'PUT', `${o.inBase}/permissions`, { principal: { type: 'user', id: userId }, scope: { level: 'base', id: o.base }, permission: 'token.create' });
    await o.signIn(who);
  }
  for (const [who, isAllowed] of [['cleo', true], ['dora', false]] as const) {
    const steps = [script(code, { secretNames: ['KEY'] }), other];
    const { secret: token } = await o.must(who, 'POST', '/me/tokens', { name: 'T', canWrite: true, canWriteScripts: true, baseIds: [o.base] });
    const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
    const call = (method: string, path: string, body?: unknown) => fetch(`${o.running.url}/api/v1${path}`, { method, headers, body: body === undefined ? null : JSON.stringify(body) });
    expect((await call('POST', o.all, { name: 'By token', draft: draft(...steps) })).status, who).toBe(isAllowed ? 200 : 403);
    expect((await call('PATCH', `${o.all}/${id}`, { draft: draft(...steps) })).status, who).toBe(isAllowed ? 200 : 403);
    const asked = await fetch(`${o.running.url}/mcp`, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'create_automation', arguments: { base_id: o.base, name: 'By AI', draft: draft(...steps) } } }) });
    const words = await asked.text();
    expect(words.includes('which is not shared with you'), words).toBe(!isAllowed);
    for (const [method, path, body] of [['GET', ''], ['PUT', `/${secret}/sharing`, maker], ['POST', `/${secret}/allow`, { automations: [{ id, revision: 1 }] }], ['POST', `/${secret}/stop`, { automationId: null }]] as const) {
      expect((await call(method, `${secretsOf(o)}${path}`, body)).status, `${who} ${method} ${path}`).toBe(403);
    }
  }
});
