import { afterEach, expect, it } from 'vitest';
import { TASKS, id, record } from './support/data.ts';
import { Refusal, endRunners, runScript, valueOf } from './support/server.ts';

afterEach(endRunners);
const OPEN = { id: id('sel', 'Open'), name: 'Open', color: 'blue' };
const byId = (values: Record<string, unknown>) => Object.fromEntries(Object.entries(values).map(([name, value]) => [id('fld', name), value]));

it('sends new, changed and deleted records with field IDs', async () => {
  const run = await runScript(`
    const table = base.getTable('Tasks');
    output.set('one', await table.createRecordAsync({ Name: 'A', [table.getField('Hours').id]: 1, Notes: undefined, Due: null }));
    output.set('two', await table.createRecordsAsync([{ fields: { Name: 'B' } }, { fields: {} }]));
    output.set('nothing', [await table.createRecordsAsync([]), await table.updateRecordsAsync([]), await table.deleteRecordsAsync([])]);
    output.set('void', [await table.updateRecordAsync('rec1', { Name: '' }) === undefined, await table.updateRecordsAsync([{ id: 'rec1', fields: { Done: true } }]) === undefined]);
    await table.deleteRecordAsync({ id: 'rec1' });
    await table.deleteRecordsAsync(['rec2', { id: 'rec3' }]);`, { createRecords: ({ records }) => records.map((_, at) => `rec${at}`) });
  expect(run.error).toBeNull();
  expect(run.outputs).toEqual({ one: 'rec0', two: ['rec0', 'rec1'], nothing: [[], null, null], void: [true, true] });
  expect(run.calls.map(({ name, ask }) => [name, ask])).toEqual([
    ['createRecords', { tableId: TASKS.id, records: [byId({ Name: 'A', Hours: 1, Due: null })] }],
    ['createRecords', { tableId: TASKS.id, records: [byId({ Name: 'B' }), {}] }],
    ['updateRecords', { tableId: TASKS.id, records: [{ id: 'rec1', fields: byId({ Name: '' }) }] }],
    ['updateRecords', { tableId: TASKS.id, records: [{ id: 'rec1', fields: byId({ Done: true }) }] }],
    ['deleteRecords', { tableId: TASKS.id, recordIds: ['rec1'] }],
    ['deleteRecords', { tableId: TASKS.id, recordIds: ['rec2', 'rec3'] }],
  ]);
});

it('takes a Date for dates, and everything that was read can be written back', async () => {
  const cells = { State: OPEN, Tags: [OPEN], Project: [{ id: 'recP', name: 'House' }], Files: [{ id: 'att1', filename: 'a.pdf', type: 'application/pdf', size: 3, url: 'http://localhost/a' }], Done: true, Hours: 2 };
  const run = await runScript(`
    const table = base.getTable('Tasks');
    const one = (await table.selectRecordsAsync()).records[0];
    await table.updateRecordAsync(one, { Due: new Date('2026-12-31T23:30:00Z'), Start: new Date('2026-12-31T23:30:00Z'), State: { name: 'Done' } });
    await table.updateRecordAsync(one, Object.fromEntries(['State', 'Tags', 'Project', 'Files', 'Done', 'Hours', 'Notes'].map((name) => [name, one.getCellValue(name)])));`, { selectRecords: () => [record('One', cells)] });
  expect(run.error).toBeNull();
  const written = run.calls.slice(1).map((call) => (call.name === 'updateRecords' ? call.ask.records[0]?.fields : null));
  expect(written).toEqual([byId({ Due: '2026-12-31', Start: '2026-12-31T23:30:00.000Z', State: { name: 'Done' } }), byId({ ...cells, Notes: null })]);
});

it('refuses before anything is sent what would arrive as something else', async () => {
  const run = await runScript(`
    const table = base.getTable('Tasks');
    const errors = []; const attempt = async (run) => { try { await run(); errors.push(null); } catch (error) { errors.push(error.message); } };
    const round = {}; round.round = round;
    for (const value of [NaN, Infinity, 1n, () => 1, Symbol('s'), new Map(), new Set(), round, new Uint8Array(2), { a: [NaN] }]) await attempt(() => table.updateRecordAsync('rec1', { Notes: value }));
    await attempt(() => table.updateRecordAsync('rec1', { Due: new Date('never') }));
    await attempt(() => table.updateRecordAsync('rec1', { Sum: 1 }));
    await attempt(() => table.updateRecordAsync('rec1', { Nmae: 1 }));
    await attempt(() => table.updateRecordAsync('rec1'));
    await attempt(() => table.createRecordsAsync([{ Name: 'x' }]));
    await attempt(() => table.updateRecordsAsync([{ fields: {} }]));
    await attempt(() => table.createRecordsAsync('x'));
    await attempt(() => table.createRecordsAsync(Array.from({ length: 51 }, () => ({ fields: {} }))));
    await attempt(() => table.deleteRecordsAsync(Array.from({ length: 120 }, () => 'rec1')));
    output.set('errors', errors);`);
  expect(run.calls).toEqual([]);
  expect(run.outputs['errors']).toEqual([
    'NaN or Infinity', 'NaN or Infinity', 'a BigInt', 'a function', 'a symbol', 'a Map (use Object.fromEntries)', 'a Set (use [...set])', 'a value that contains itself', 'binary data', 'NaN or Infinity',
  ].map((what) => `The field "Notes": ${what} can't be sent or saved`).concat([
    'The field "Due": this Date is no valid date', 'The field "Sum" is filled by the server, a script can\'t write to it', 'The table "Tasks" has no field "Nmae". Did you mean "Name"?',
    'The fields need to be an object, like { "Name": … }', 'Each record needs the shape { fields: { … } }', 'A record or its ID is needed here', 'createRecordsAsync needs a list of records',
    'createRecordsAsync takes at most 50 records at once, these are 51. Send them in parts: while (records.length > 0) await table.createRecordsAsync(records.splice(0, 50));',
    'deleteRecordsAsync takes at most 50 records at once, these are 120. Send them in parts: while (records.length > 0) await table.deleteRecordsAsync(records.splice(0, 50));',
  ]));
});

it('an answer that says no becomes an error of the script, with its code', async () => {
  expect(await valueOf(`
    try { await base.getTable('Tasks').updateRecordAsync('rec1', { Name: 'x' }); } catch (error) { return [error instanceof Error, error.name, error.message, error.code]; }`, {
    updateRecords: () => { throw new Refusal('notFound', 'This record is not there'); },
  })).toEqual([true, 'Error', 'This record is not there', 'notFound']);
});
