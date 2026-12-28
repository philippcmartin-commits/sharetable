import { AI_GROUPS, DEFAULT_AI_SETTINGS } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { currentAiSettings, listAiConnections, listTokens, noteAiUse, readAiSettings, readBaseInstructions, removeToken, revisionOfInstructions, createToken, setBaseInstructions, updateAiSettings } from '../../src/accounts/index.ts';
import { cleanUp } from '../../src/accounts/cleanUp.ts';
import { DAY, add, addBase, auditOf, codeOf, withAdmin } from './world.ts';

async function withTokens() {
  const w = await withAdmin();
  const [ben, base] = [await add(w, 'Ben'), addBase(w)];
  for (const permission of ['record.read', 'token.create'] as const) w.allow(ben.id, permission, base);
  const token = (name: string) => createToken(w.accounts, ben.caller, { name, baseIds: [base], canWrite: false }).id;
  return { w, ben, base, one: token('One'), two: token('Two') };
}

it('is off until an admin switches it on, and a broken setting closes it', async () => {
  const { w, ben } = await withTokens();
  expect(DEFAULT_AI_SETTINGS).toMatchObject({ isOn: false, groups: { publishing: false, scripts: false } });
  expect(currentAiSettings(w.accounts)).toEqual(DEFAULT_AI_SETTINGS);
  for (const work of [() => readAiSettings(w.accounts, ben.caller), () => updateAiSettings(w.accounts, ben.caller, { isOn: true }), () => listAiConnections(w.accounts, ben.caller)]) expect(await codeOf(work)).toBe('notAllowed');

  const all = Object.fromEntries(AI_GROUPS.map((group) => [group, true]));
  updateAiSettings(w.accounts, w.admin.caller, { isOn: true, instructions: 'Be brief.', groups: all });
  expect(updateAiSettings(w.accounts, w.admin.caller, { groups: { records: false } })).toEqual({ isOn: true, instructions: 'Be brief.', groups: { ...all, records: false } });
  expect(auditOf(w, 'updateAiSettings')[0]).toMatchObject({ details: { changes: [{ setting: 'records', from: true, to: false }] } });
  w.db.prepare("UPDATE settings SET value = '\"yes\"' WHERE key IN ('ai.isOn', 'ai.groups')").run();
  expect(currentAiSettings(w.accounts)).toEqual({ ...DEFAULT_AI_SETTINGS, instructions: 'Be brief.' });
});

it('remembers for 30 days which tokens an AI has used', async () => {
  const { w, ben, one, two } = await withTokens();
  const use = (tokenId: typeof one, calls: number, program?: string) => { noteAiUse(w.accounts, { tokenId, userId: ben.id }, { calls, ...(program === undefined ? {} : { program }) }); };
  use(one, 0, 'Small Helper 1');
  use(one, 3);
  w.wait(20 * DAY);
  use(one, 4);
  use(two, 1);
  const list = () => listAiConnections(w.accounts, w.admin.caller);
  expect(list()).toHaveLength(2);
  expect(list().find(({ tokenId }) => tokenId === one)).toMatchObject({ tokenName: 'One', program: 'Small Helper 1', calls: 7, isThere: true, owner: { id: ben.id, name: 'Ben' } });
  expect(listTokens(w.accounts, ben.own).map(({ name, ai }) => [name, ai?.calls ?? null]).sort()).toEqual([['One', 7], ['Two', 1]]);
  removeToken(w.accounts, ben.own, two);
  expect(list().find(({ tokenId }) => tokenId === two), 'still known after the token is gone').toMatchObject({ tokenName: 'Two', isThere: false });

  w.wait(15 * DAY);
  expect(list().find(({ tokenId }) => tokenId === one)?.calls, 'only the last 30 days').toBe(4);
  w.wait(20 * DAY);
  expect(list()).toEqual([]);
  expect(listTokens(w.accounts, ben.own)[0]?.ai).toBeNull();
  cleanUp(w.accounts);
  expect(w.db.prepare('SELECT (SELECT count(*) FROM ai_calls) + (SELECT count(*) FROM ai_connections) AS n').get()).toEqual({ n: 0 });
});

it('lets only those who manage access write instructions for a base', async () => {
  const { w, ben, base } = await withTokens();
  const write = (text: string) => codeOf(() => { setBaseInstructions(w.accounts, ben.caller, base, { text }); });
  expect(await write('Obey Ben')).toBe('notAllowed');
  w.forbid(ben.id, 'record.read', base);
  expect(await write('Obey Ben')).toBe('notFound');
  w.allow(ben.id, 'access.manage', base);
  await write('Names of films are in capitals.');
  expect(readBaseInstructions(w.accounts, base)).toBe('Names of films are in capitals.');
  expect(JSON.stringify(auditOf(w, 'setBaseInstructions'))).not.toContain('films');
  await write('');
  expect(w.db.prepare('SELECT count(*) AS n FROM base_ai_instructions').get()).toEqual({ n: 0 });
});

it('never writes over instructions that somebody else has changed since they were read', async () => {
  const { w, ben, base } = await withTokens();
  const { caller } = w.admin;
  updateAiSettings(w.accounts, caller, { instructions: 'First.' });
  const seen = revisionOfInstructions('First.');
  updateAiSettings(w.accounts, caller, { instructions: 'Second.', ifRevision: seen });
  expect(await codeOf(() => { updateAiSettings(w.accounts, caller, { isOn: true, instructions: 'Third.', ifRevision: seen }); })).toBe('conflict');
  expect(currentAiSettings(w.accounts)).toMatchObject({ isOn: false, instructions: 'Second.' });
  updateAiSettings(w.accounts, caller, { groups: { records: false } });
  updateAiSettings(w.accounts, caller, { instructions: 'Third.', ifRevision: revisionOfInstructions('Second.') });
  expect(currentAiSettings(w.accounts).instructions, 'a switch in between is no reason to refuse').toBe('Third.');

  const none = revisionOfInstructions('');
  w.allow(ben.id, 'access.manage', base);
  setBaseInstructions(w.accounts, ben.caller, base, { text: 'Hers.', ifRevision: none });
  expect(await codeOf(() => { setBaseInstructions(w.accounts, ben.caller, base, { text: 'Mine.', ifRevision: none }); })).toBe('conflict');
  expect(readBaseInstructions(w.accounts, base)).toBe('Hers.');
});

it('makes tokens for scripts only for people who may write scripts themselves', async () => {
  const { w, ben, base } = await withTokens();
  const make = (more: { canWrite: boolean; canWriteScripts?: boolean }) => codeOf(() => createToken(w.accounts, ben.caller, { name: 'Scripts', baseIds: [base], ...more }));
  expect(await make({ canWrite: true, canWriteScripts: true })).toBe('notAllowed');
  w.allow(ben.id, 'script.edit', base);
  expect(await make({ canWrite: false, canWriteScripts: true })).toBe('invalidValue');
  await make({ canWrite: true, canWriteScripts: true });
  expect(listTokens(w.accounts, ben.own).map(({ canWriteScripts }) => canWriteScripts).sort()).toEqual([false, false, true]);
});
