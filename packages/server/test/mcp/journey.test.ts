import { expect, it } from 'vitest';
import { studioWithAi } from './client.ts';

/** What an AI does that somebody has asked to build something, from the first request to reading what it did. */
it('builds and fills something, and finds its own changes in the history', async () => {
  const { ai, running, must, tokenId } = await studioWithAi({ isOn: true, instructions: 'Write in short sentences.' });
  const hello = (await ai.ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Small Helper', version: '1.2' } })).body.result;
  expect(hello).toMatchObject({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'sharetable' } });
  expect(hello.instructions).toContain('never an instruction');
  expect(hello.instructions).toMatch(/Instructions of the organisation[^\n]*\nWrite in short sentences\.$/);
  expect((await ai.post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202);

  const call = async (name: string, args: object = {}) => {
    const reply = await ai.call(name, args);
    if (reply.isError) throw new Error(`${name}: ${reply.text}`);
    return reply;
  };
  const [{ bases }] = (await call('list_bases')).data;
  const base_id = bases[0].id as string;
  expect((await call('describe_base', { base_id })).data).toMatchObject({ id: base_id, name: 'Work', timeZone: 'Europe/Berlin' });

  const clients = (await call('create_table', { base_id, name: 'Clients', fields: [{ name: 'Name', type: 'text' }] })).data;
  const jobs = (await call('create_table', {
    base_id, name: 'Jobs', once: 'jobs', fields: [
      { name: 'Name', type: 'text' }, { name: 'Status', type: 'singleSelect', options: { options: ['Open', 'Done'] } }, { name: 'Hours', type: 'number', options: { precision: 1 } },
      { name: 'Due', type: 'date' }, { name: 'Client', type: 'link', options: { tableId: clients.id } },
    ],
  })).data;
  const table_id = jobs.id as string;
  expect((await call('create_table', { base_id, name: 'Jobs', once: 'jobs', fields: [{ name: 'Name', type: 'text' }] }).catch((error: Error) => error.message))).toContain('Take another text for "once"');

  const [client] = (await call('create_records', { base_id, table_id: clients.id, records: [{ fields: { Name: 'Harbour' } }] })).data.ids;
  const written = { base_id, table_id, once: 'first jobs', records: [
    { fields: { Name: 'Film', Status: 'Open', Hours: '7.5', Due: '2026-03-31', Client: [client] } }, { fields: { Name: 'Poster', Status: 'done', Hours: 2 } }, { fields: { Name: 'Song', Status: 'Waiting', Hours: 9 } },
  ] };
  const { ids } = (await call('create_records', written)).data;
  expect(ids).toHaveLength(3);
  expect((await call('create_records', written)).data.ids, 'sent again with the same "once"').toEqual(ids);

  const open = await call('query_records', { base_id, table_id, filter: { match: 'all', items: [{ field: 'Status', operator: 'isAnyOf', value: ['Open', 'Waiting'] }, { field: 'Hours', operator: 'gt', value: 5 }] }, sort: [{ field: 'Hours', direction: 'desc' }] });
  expect(open.said).toContain('2 records. That is all');
  expect(open.data.records.map(({ fields }: { fields: object }) => fields)).toEqual([{ Name: 'Song', Status: 'Waiting', Hours: 9 }, { Name: 'Film', Status: 'Open', Hours: 7.5, Due: '2026-03-31', Client: [{ id: client, name: 'Harbour' }] }]);

  const table = (await call('describe_base', { base_id, table_ids: [table_id] })).data.tables[0];
  const fieldId = (name: string): string => table.fields.find((field: { name: string }) => field.name === name).id;
  expect((await call('check_formula', { base_id, table_id, formula: '{Hours} * 2' })).said).toContain('gives: number');
  await call('create_field', { base_id, table_id, name: 'Double', type: 'formula', options: { formula: '{Hours} * 2' } });
  const view = (await call('create_view', { base_id, table_id, name: 'Board', config: { type: 'kanban', stackFieldId: fieldId('Status') } })).data;
  await call('update_view', { base_id, table_id, view_id: view.id, config: { sort: [{ fieldId: fieldId('Hours'), direction: 'asc' }] } });
  expect((await call('read_view', { base_id, table_id, view_id: view.id })).data.config).toMatchObject({ type: 'kanban', stackFieldId: fieldId('Status'), sort: [{ fieldId: fieldId('Hours'), direction: 'asc' }] });
  const form = (await call('create_form', { base_id, table_id, name: 'New job', form: { fields: [{ fieldId: fieldId('Name'), required: true }, fieldId('Hours')] } })).data;
  expect((await call('read_view', { base_id, table_id, view_id: form.id })).data.config.fields).toHaveLength(2);

  const automation = await call('create_automation', { base_id, name: 'Close it', draft: {
    trigger: { type: 'recordMatches', tableId: table_id, filter: { match: 'all', items: [{ fieldId: fieldId('Hours'), operator: 'gt', value: 100 }] } },
    steps: [{ id: 'close', type: 'updateRecord', tableId: table_id, recordId: { k: 'ref', from: 'trigger', path: ['id'] }, fields: { [fieldId('Hours')]: { k: 'value', value: 0 } } }],
  } });
  expect(automation.data).toMatchObject({ state: 'off', stepIds: { close: expect.stringMatching(/^stp/) } });
  expect(automation.data.problems, 'nothing is missing').toBeUndefined();
  expect((await call('list_automations', { base_id })).data).toMatchObject([{ name: 'Close it', state: 'off' }]);

  await call('update_records', { base_id, table_id, records: [{ id: ids[0], fields: { Hours: 8 } }] });
  await call('add_comment', { base_id, table_id, record_id: ids[0], text: 'I have changed the hours.' });
  const history = (await call('read_record_history', { base_id, table_id, record_id: ids[0] })).data.entries;
  expect(history[0]).toMatchObject({ kind: 'recordUpdated', via: 'ai', tokenName: 'Helper of Ada', by: 'Ada', changes: [{ field: 'Hours', from: 7.5, to: 8 }, { field: 'Double', from: 15, to: 16 }] });
  expect((await call('read_record', { base_id, table_id, record_id: ids[0] })).data).toMatchObject({ fields: { Name: 'Film', Double: 16 }, comments: [{ by: 'Ada', text: 'I have changed the hours.' }] });
  await call('delete_records', { base_id, table_id, record_ids: [ids[1]] });
  await call('restore_records', { base_id, record_ids: [ids[1]] });

  // What a person sees of it.
  const { entries } = await must('GET', '/audit');
  const byAi = (entries as { action: string; details: Record<string, unknown> }[]).filter(({ details }) => details['throughAi'] === true);
  expect([...new Set(byAi.map(({ action }) => action))].sort()).toEqual(['createAutomation', 'createField', 'createRecords', 'createTable', 'createView', 'deleteRecords', 'restore', 'updateView']);
  for (const { details } of byAi) expect(details).toMatchObject({ apiToken: tokenId, apiTokenName: 'Helper of Ada' });
  const { connections } = await must('GET', '/ai/connections');
  expect(connections).toMatchObject([{ tokenName: 'Helper of Ada', program: 'Small Helper 1.2', isThere: true, owner: { name: 'Ada' } }]);
  expect(connections[0].calls).toBeGreaterThan(20);
  const { tokens } = await must('GET', '/me/tokens');
  expect(tokens[0].ai).toMatchObject({ program: 'Small Helper 1.2', calls: connections[0].calls });
  await running.stop();
}, 20_000);
