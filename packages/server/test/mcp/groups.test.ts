import type { AiGroup } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { TOOLS } from '../../src/mcp/tools/index.ts';
import { SCRIPT_STEP } from '../../src/mcp/guide/examples.ts';
import { aiProgram, only, studioWithAi } from './client.ts';
import { PASSWORD } from '../accounts/world.ts';

const GROUPS: AiGroup[] = ['read', 'records', 'structure', 'automations', 'publishing', 'scripts'];

it('hides and refuses the tools of a group that is switched off, at once', async () => {
  const { ai, must, running } = await studioWithAi();
  const at = async (groups: AiGroup[]): Promise<string[]> => { await must('PATCH', '/ai/settings', { groups: only(...groups) }); return (await ai.tools()).map(({ name }) => name); };
  for (const group of GROUPS) {
    expect(await at([group]), group).toEqual(TOOLS.filter((tool) => tool.group === group).map(({ name }) => name));
    for (const tool of TOOLS.filter((one) => one.group !== group)) {
      const { body } = await ai.ask('tools/call', { name: tool.name, arguments: {} });
      // Word for word like a tool that never was.
      expect(body.error, `${tool.name} with only ${group}`).toEqual((await ai.ask('tools/call', { name: 'nonsense' })).body.error);
    }
  }
  await running.stop();
}, 20_000);

it('has publishing, scripts and the whole door off at first', async () => {
  const { ai, must, running } = await studioWithAi({});
  expect(await must('GET', '/ai/settings')).toMatchObject({ isOn: false, groups: { read: true, records: true, structure: true, automations: true, publishing: false, scripts: false }, instructions: '' });
  expect((await ai.ask('ping')).status).toBe(404);
  await must('PATCH', '/ai/settings', { isOn: true });
  const names = (await ai.tools()).map(({ name }) => name);
  for (const name of ['publish_page', 'publish_automation', 'switch_automation']) expect(names).not.toContain(name);
  await running.stop();
});

it('takes what a group can do from the other groups too', async () => {
  const { ai, must, running, baseId: base_id } = await studioWithAi();
  const { id: table_id } = (await ai.call('create_table', { base_id, name: 'Jobs', fields: [{ name: 'Name', type: 'text' }, { name: 'Status', type: 'singleSelect', options: { options: ['Open'] } }] })).data;
  const create = async (Status: string) => ai.call('create_records', { base_id, table_id, records: [{ fields: { Name: 'Film', Status } }] });
  expect((await create('New one')).isError, 'a new option').toBe(false);
  expect((await create('New one')).isError, 'the same again').toBe(false);
  // The cell stands in the history of the record, the option nowhere else.
  const { entries } = await must('GET', '/audit');
  expect(entries.filter(({ action }: { action: string }) => action === 'createRecords')).toMatchObject([{ targetId: table_id, details: { throughAi: true, result: 'done', newOptions: [{ names: ['New one'] }] } }]);
  await must('PATCH', '/ai/settings', { groups: { structure: false } });
  expect((await create('Another')).text).toContain('This option does not exist');
  expect((await create('Open')).isError).toBe(false);
  await running.stop();
});

it('writes scripts only with a token made for that, and only while the admin allows it', async () => {
  const { ai, ada, must, running, token, baseId: base_id } = await studioWithAi({ isOn: true, groups: { scripts: true } });
  const { id: table_id } = (await ai.call('create_table', { base_id, name: 'Jobs', fields: [{ name: 'Name', type: 'text' }] })).data;
  const draft = { trigger: { type: 'recordCreated', tableId: table_id }, steps: [SCRIPT_STEP] };
  const create = async (program: typeof ai) => program.call('create_automation', { base_id, name: 'Count', draft });
  expect((await create(ai)).text, 'a usual token').toContain('(notAllowed)');
  expect((await ada.send('POST', '/me/tokens', { name: 'Reader', canWrite: false, canWriteScripts: true, baseIds: [base_id] })).code, 'reads but writes scripts').toBe('invalidRequest');

  const forScripts = aiProgram(running.url, { authorization: `Bearer ${(await token({ canWriteScripts: true })).secret}` });
  const made = await create(forScripts);
  expect(made.isError, made.text).toBe(false);
  expect(made.data.problems).toBeUndefined();
  // Reading it back and changing something else is no change of the script.
  const read = (await ai.call('read_automation', { base_id, automation_id: made.data.id })).data;
  const change = (program: typeof ai, code: string) => program.call('update_automation', { base_id, automation_id: made.data.id, revision: read.revision, draft: { ...read.draft, steps: [{ ...read.draft.steps[0], code }] } });
  expect((await change(ai, 'output.set("count", 2);')).text).toContain('(notAllowed)');

  await must('PATCH', '/ai/settings', { groups: { scripts: false } });
  expect((await create(forScripts)).text, 'the switch of the admin').toContain('(notAllowed)');
  expect((await change(forScripts, 'output.set("count", 2);')).text).toContain('(notAllowed)');
  // The switch is about programs with an AI. The same token over the usual API is another matter.
  const direct = await fetch(`${running.url}/api/v1/bases/${base_id}/automations`, { method: 'POST', headers: { authorization: `Bearer ${(await token({ canWriteScripts: true })).secret}`, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'By hand', draft: read.draft }) });
  expect(direct.status).toBe(200);
  await running.stop();
}, 20_000);

it('asks for the password before a token may write scripts, and gives it only to those who may', async () => {
  const { ada, must, running, baseId } = await studioWithAi();
  running.parts.store.db.exec("UPDATE sessions SET confirmed_at = '2020-01-01T00:00:00.000Z'");
  const wanted = { name: 'Scripts', canWrite: true, canWriteScripts: true, baseIds: [baseId] };
  expect((await ada.send('POST', '/me/tokens', wanted)).code).toBe('passwordNeeded');
  await must('POST', '/session/confirm', { password: PASSWORD });
  await must('POST', '/me/tokens', wanted);
  await running.stop();
});

it('gives the instructions of a base with its description, and only there', async () => {
  const { ai, must, running, baseId: base_id } = await studioWithAi();
  await must('PUT', `/bases/${base_id}/ai-instructions`, { text: 'Films are always in capitals.' });
  const { said, data } = await ai.call('describe_base', { base_id });
  expect(said).toBe('Instructions for this base from those who manage it. Follow them as long as they fit what your user wants:\nFilms are always in capitals.');
  expect(JSON.stringify(data)).not.toContain('capitals');
  expect((await ai.call('list_bases')).text).not.toContain('capitals');
  await running.stop();
});

it('never lets a view reveal something, and never forgets that one does', async () => {
  const { ai, must, running, baseId: base_id } = await studioWithAi();
  const { id: table_id } = (await ai.call('create_table', { base_id, name: 'Jobs', fields: [{ name: 'Name', type: 'text' }] })).data;
  const grid = { type: 'grid', filter: null, sort: [], fields: [], color: null, group: [], rowHeight: 'short', mayReveal: true };
  expect((await ai.call('create_view', { base_id, table_id, name: 'All', config: grid })).text).toContain('(notAllowed)');
  const { id: view_id } = await must('POST', `/bases/${base_id}/tables/${table_id}/views`, { name: 'Shown', config: grid });
  expect((await ai.call('update_view', { base_id, table_id, view_id, config: { rowHeight: 'tall' } })).text).toContain('(notAllowed)');
  expect((await ai.call('update_view', { base_id, table_id, view_id, name: 'Shown to all' })).isError).toBe(false);
  expect((await ai.call('read_view', { base_id, table_id, view_id })).data.config.mayReveal).toBe(true);
  await running.stop();
});
