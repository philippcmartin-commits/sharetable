import { afterEach, expect, it } from 'vitest';
import type { ScriptCalls } from '../../shared/src/index.ts';
import { TASKS, id, record } from './support/data.ts';
import { endRunners, runScript, valueOf } from './support/server.ts';

afterEach(endRunners);
type Ask = ScriptCalls['selectRecords']['ask'];
const OPEN = { id: id('sel', 'Open'), name: 'Open', color: 'blue' };
/** One error message per line of the script. */
const ERRORS = 'const errors = []; const attempt = async (run) => { try { await run(); errors.push(null); } catch (error) { errors.push(error.message); } };';

it('shows base, tables, views, fields and people', async () => {
  expect(await valueOf(`
    const table = base.getTable('Tasks');
    const view = table.getView('All tasks');
    return { base: [base.id, base.name, base.tables.map((one) => one.name)], people: base.activeCollaborators,
      found: [base.getCollaborator('Ana Sample').id, base.getCollaborator(base.activeCollaborators[0]).name, base.getCollaborator('Nobody')],
      table: [table.id, table.name, table.description, table.url, table.primaryField.name, table.fields.length, table.views.length],
      same: [base.getTable(table.id) === table, base.getTable(table) === table, table.getField('State') === table.getField(table.getField('State').id), table.fields[0] === table.primaryField],
      view: [view.id, view.name, view.type, view.url], field: [table.getField('Hours').type, table.getField('Hours').options, table.getField('Hours').isComputed, table.getField('Sum').isComputed],
      choices: table.getField('State').options.choices.map((choice) => choice.name), lookup: table.getField('ProjectState').options.result.type,
      lists: [table.fields instanceof Array, table.fields.constructor === Array] };`)).toEqual({
    base: [id('app', 'Demo'), 'Demo', ['Tasks', 'Projects']], people: [{ id: id('usr', 'Ana'), name: 'Ana Sample' }], found: [id('usr', 'Ana'), 'Ana Sample', null],
    table: [TASKS.id, 'Tasks', 'What is to do', TASKS.url, 'Name', TASKS.fields.length, 1], same: [true, true, true, true],
    view: [TASKS.views[0]?.id, 'All tasks', 'grid', TASKS.views[0]?.url], field: ['number', { precision: 1 }, false, true],
    choices: ['Open', 'Done'], lookup: 'multipleSelects', lists: [true, true],
  });
});

it('asks for what the script names: fields by name, ID or object, sorts, records, the view', async () => {
  const run = await runScript(`
    const table = base.getTable('Tasks');
    await table.selectRecordsAsync({ fields: ['Name', table.getField('Hours').id, table.getField('Done'), 'Name'], sorts: [{ field: 'Hours', direction: 'desc' }, { field: table.getField('Name') }] });
    await table.selectRecordsAsync();
    await table.getView('All tasks').selectRecordsAsync({ fields: [], recordIds: ['rec1', { id: 'rec2' }] });
    output.set('one', await table.selectRecordAsync('rec1', { fields: ['Name'] }));`);
  expect(run.error).toBeNull();
  const [chosen, all, view, one] = run.calls.map((call) => call.ask as Ask);
  expect(chosen).toEqual({ tableId: TASKS.id, fieldIds: ['Name', 'Hours', 'Done'].map((name) => id('fld', name)),
    sorts: [{ fieldId: id('fld', 'Hours'), direction: 'desc' }, { fieldId: id('fld', 'Name'), direction: 'asc' }] });
  expect(all).toEqual({ tableId: TASKS.id, fieldIds: TASKS.fields.map((field) => field.id) });
  expect(view).toEqual({ tableId: TASKS.id, viewId: TASKS.views[0]?.id, fieldIds: [], recordIds: ['rec1', 'rec2'] });
  expect(one).toEqual({ tableId: TASKS.id, fieldIds: [id('fld', 'Name')], recordIds: ['rec1'] });
  expect(run.outputs['one']).toBeNull();
});

const FULL = record('One', {
  Hours: 2.5, Done: true, State: OPEN, Tags: [OPEN], Due: '2026-12-25', Project: [{ id: 'recP', name: 'House' }], Sum: { error: 'DIV_ZERO', message: 'Division by zero' }, Number: 1,
  ProjectState: [{ linkedRecordId: 'recP', value: [OPEN, { ...OPEN, name: 'Done' }] }, { linkedRecordId: 'recQ', value: null }], Files: [{ id: 'att1', filename: 'a.pdf', type: 'application/pdf', size: 3, url: 'http://localhost/a' }],
}, { Hours: '2.5', Done: 'checked', State: 'Open', Tags: 'Open', Project: 'House', Sum: '#ERROR', ProjectState: 'Open, Done', Number: '1' });

it('gives the values of a record in the shapes that scripts expect, and as text', async () => {
  const value = await valueOf(`
    const table = base.getTable('Tasks');
    const query = await table.selectRecordsAsync();
    const [full, empty] = query.records;
    const read = (one, how) => Object.fromEntries(table.fields.map((field) => [field.name, one[how](field)]));
    return { ids: query.recordIds, same: [query.getRecord(full.id) === full, full.getCellValue('Hours') === full.getCellValue(table.getField('Hours').id)], name: full.name,
      full: read(full, 'getCellValue'), text: read(full, 'getCellValueAsString'), empty: read(empty, 'getCellValue'), emptyText: Object.values(read(empty, 'getCellValueAsString')).join('') };`,
  { selectRecords: () => [FULL, { ...record('Two'), cells: {} }] }) as Record<string, unknown>;
  expect(value).toMatchObject({ ids: [FULL.id, id('rec', 'Two')], same: [true, true], name: 'One' });
  expect(value['full']).toEqual({
    Name: 'One', Notes: null, Hours: 2.5, Done: true, State: OPEN, Tags: [OPEN], Due: '2026-12-25', Start: null, Project: [{ id: 'recP', name: 'House' }],
    // Only the values: not which record each comes from, and none for an empty one.
    ProjectState: [OPEN, { ...OPEN, name: 'Done' }], Files: [{ id: 'att1', filename: 'a.pdf', type: 'application/pdf', size: 3, url: 'http://localhost/a' }],
    Sum: { error: 'DIV_ZERO', message: 'Division by zero' }, Number: 1,
  });
  expect(value['text']).toMatchObject({ Name: 'One', Notes: '', Hours: '2.5', Done: 'checked', State: 'Open', Due: '2026-12-25', ProjectState: 'Open, Done', Sum: '#ERROR!' });
  expect(value['empty']).toEqual({ ...Object.fromEntries(TASKS.fields.map((field) => [field.name, null])), Done: false });
  expect(value['emptyText']).toBe('');
});

it('records are copies: nothing that a script does to a value changes the next reading', async () => {
  expect(await valueOf(`
    const one = (await base.getTable('Tasks').selectRecordsAsync()).records[0];
    const tags = one.getCellValue('Tags');
    tags[0].name = 'changed'; tags.push('more');
    one.getCellValue('State').id = 'x';
    return [one.getCellValue('Tags'), one.getCellValue('State'), tags instanceof Array, tags[0] instanceof Object];`, { selectRecords: () => [FULL] })).toEqual([[OPEN], OPEN, true, true]);
});

it('says what is wrong and what may be meant', async () => {
  const run = await runScript(`${ERRORS}
    const table = base.getTable('Tasks');
    const query = await table.selectRecordsAsync({ fields: ['Name'] });
    await attempt(() => base.getTable('tasks '));
    await attempt(() => base.getTable('Invoices'));
    await attempt(() => table.getField('ProjetState'));
    await attempt(() => table.getView('All'));
    await attempt(() => base.getTable(undefined));
    await attempt(() => query.records[0].getCellValue('Hours'));
    await attempt(() => query.records[0].getCellValueAsString('Hour'));
    await attempt(() => query.getRecord('rec9'));
    await attempt(() => table.selectRecordsAsync({ filterByFormula: 'x' }));
    await attempt(() => table.selectRecordsAsync({ fields: 'Name' }));
    await attempt(() => table.selectRecordsAsync({ sorts: [{ field: 'Name', direction: 'up' }] }));
    await attempt(() => table.selectRecordsAsync({ recordIds: Array.from({ length: 101 }, (_, at) => 'rec' + at) }));
    await attempt(() => table.selectRecordAsync());
    output.set('errors', errors);`, { selectRecords: () => [FULL] });
  expect(run.outputs['errors']).toEqual([
    'This base has no table "tasks ". Did you mean "Tasks"?', 'This base has no table "Invoices".', 'The table "Tasks" has no field "ProjetState". Did you mean "ProjectState" or "State"?',
    'The table "Tasks" has no view "All". Did you mean "All tasks"?', 'This base has no table "undefined".',
    'The field "Hours" was not read with these records. Add it to "fields" where the script selects them.', 'The table "Tasks" has no field "Hour". Did you mean "Hours"?',
    'These records have none with the ID "rec9"', 'There is no option "filterByFormula" for reading records. Filter with JavaScript after reading: query.records.filter(…)', '"fields" needs a list',
    '"sorts" needs entries like { field: "Name", direction: "asc" }, and the direction is "asc" or "desc"', '"recordIds" takes at most 100 at once, these are 101', 'A record or its ID is needed here',
  ]);
  expect(run.calls).toHaveLength(1);
});

it('puts the parts of a long answer together in their order', async () => {
  const many = Array.from({ length: 3000 }, (_, at) => ({ ...record(String(at)), id: `rec${String(at).padStart(14, '0')}` as const }));
  expect(await valueOf(`
    const query = await base.getTable('Tasks').selectRecordsAsync({ fields: ['Name'] });
    return [query.records.length, query.records.every((one, at) => one.name === String(at)), query.recordIds.length];`, { selectRecords: () => many })).toEqual([3000, true, 3000]);
});
