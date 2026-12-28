import { beforeAll, describe, expect, it } from 'vitest';
import { DEPENDENCY_LIMITS, newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { create, script } from '../automations/running.ts';
import { studio, when } from '../pages/studio.ts';
import type { Studio } from '../pages/studio.ts';
import { asked, fieldsIn, grid, lines } from './asked.ts';

let s: Studio;
let ask: ReturnType<typeof asked>;
beforeAll(async () => { s = await studio(); ask = asked(s.must, s.base); });
const number = (name: string) => s.field(s.tasks, name, 'number', { precision: 0 });
const formula = (name: string, text: string) => s.field(s.tasks, name, 'formula', { formula: text });
const further = async (id: string, side: 'usedBy' | 'uses' = 'usedBy') => fieldsIn((await ask(id))[side]).map(({ name, more }) => [name, more]);

it('lists the first of very many, and still counts all of them', async () => {
  const field = await number('Popular');
  const add = s.db.prepare("INSERT INTO views (id, table_id, name, type, config, position, created_at) VALUES (?, ?, ?, 'grid', ?, ?, '2026-12-01T00:00:00.000Z')");
  for (let at = 0; at <= DEPENDENCY_LIMITS.items; at += 1) add.run(newId('view'), s.tasks, `View ${at}`, JSON.stringify(grid({ sort: [{ fieldId: field, direction: 'asc' }] })), 1000 + at);
  const { count, groups: [group] } = (await ask(field)).usedBy;
  expect([count, group?.count, group?.items.length, group?.hasMore]).toEqual([501, 501, 500, true]);
  expect(group?.items.at(-1)).toMatchObject({ name: 'View 499' });
});

describe('one step after the other', () => {
  it('each line says whether there is more behind it, in both directions and across tables', async () => {
    const [first, link] = [await number('First'), await s.link(s.log, s.tasks, 'Task')];
    const second = await formula('Second', '{First} + 1');
    await formula('Third', '{First} + 2');
    const across = await s.field(s.log, 'Across', 'lookup', { linkFieldId: link, targetFieldId: second, filter: null });
    await s.field(s.log, 'End', 'formula', { formula: 'COUNTA({Across})' });
    expect(await further(first)).toEqual([['Second', true], ['Third', false]]);
    expect(await further(second)).toEqual([['Across', true]]);
    expect(await further(across)).toEqual([['End', false]]);
    expect(await further(across, 'uses')).toEqual([['Second', true], ['Task', true]]);
    expect(await further(second, 'uses')).toEqual([['First', false]]);
    // A view is something, too.
    await s.must('ada', 'POST', `${s.inBase}/tables/${s.log}/views`, { name: 'Late', config: grid({ sort: [{ fieldId: across, direction: 'asc' }] }) });
    expect((await further(second))).toEqual([['Across', true]]);
  });
  it('only the way back is no more, and what is hidden is not hinted at', async () => {
    const [link] = [await s.link(s.log, s.tasks, 'Pair')];
    const other = fieldsIn((await ask(link)).usedBy)[0]!;
    expect([other.roles, other.more]).toEqual([['otherSide'], false]);
    const base = await number('Start');
    const middle = await formula('Middle', '{Start} + 1');
    await s.person('mia', 'editor');
    const end = await formula('Hidden end', '{Middle} + 1');
    const seen = async (who: string) => fieldsIn((await ask(base, who)).usedBy).map(({ more }) => more);
    expect(await seen('mia')).toEqual([true]);
    await s.fieldRule('mia', end, 'hidden');
    await s.signIn('mia');
    expect(await seen('mia')).toEqual([false]);
    expect(await seen('ada')).toEqual([true]);
    expect((await ask(middle, 'mia')).usedBy).toEqual({ count: 0, groups: [], hidden: false });
  });
});

describe('what is broken or gone', () => {
  it('a circle and a formula with a mistake, as an older program may have left them, say what they are made of', async () => {
    const start = await number('Ring');
    const one = await formula('Ring one', '{Ring} + 1');
    const two = await formula('Ring two', '{Ring one} + 1');
    const broken = await formula('Broken', '{Ring} * 2');
    const write = s.db.prepare('UPDATE fields SET options = json_set(options, \'$.formula\', ?) WHERE id = ?');
    write.run(`{${two}} + {${start}}`, one);
    write.run(`{${start}} * (2`, broken);
    await s.restart();
    expect(await further(one)).toEqual([['Ring two', false]]);
    expect(await further(two)).toEqual([['Ring one', false]]);
    expect(await further(start)).toEqual([['Ring one', true], ['Broken', false]]);
    expect(lines((await ask(broken)).uses)).toEqual(['field Ring: formula']);
  });
  it('a field in the trash has no list and stands in none, but is missed by whoever is made of it', async () => {
    const field = await number('Goes');
    const twice = await formula('Needs it', '{Goes} * 2');
    await s.remove(s.tasks, twice);
    expect((await ask(field)).usedBy).toEqual({ count: 0, groups: [], hidden: false });
    expect((await s.send('ada', 'GET', `${s.inBase}/fields/${twice}/dependencies`)).status).toBe(404);
    await s.must('ada', 'POST', `${s.inBase}/trash/restore`, { id: twice });
    await s.remove(s.tasks, field);
    expect((await ask(twice)).uses).toEqual({ count: 0, groups: [], hidden: true });
  });
  it('views, pages and tables in the trash don’t count', async () => {
    const field = await number('Left alone');
    const id = (await s.must('ada', 'POST', `${s.inBase}/tables/${s.tasks}/views`, { name: 'Gone', config: grid({ filter: when(field, 'gt', 1) }) })).id;
    expect((await ask(field)).usedBy.count).toBe(1);
    await s.must('ada', 'DELETE', `${s.inBase}/tables/${s.tasks}/views/${id}`);
    expect((await ask(field)).usedBy).toEqual({ count: 0, groups: [], hidden: false });
  });
});

it('the warning before deleting and changing says the same as the list', async () => {
  const field = await number('Watched');
  const reader = [await formula('Reader A', '{Watched} * 2'), await formula('Reader B', '{Watched} * 3')];
  await s.must('ada', 'POST', `${s.inBase}/tables/${s.tasks}/views`, { name: 'Many', config: grid({ filter: when(field, 'gt', 1) }) });
  const { id } = await s.must('ada', 'POST', `${s.inBase}/automations`, { name: 'Still a draft', draft: { trigger: { type: 'recordUpdated', tableId: s.tasks, viewId: null, fieldIds: [field] }, steps: [] } });
  await s.automation({ type: 'recordUpdated', tableId: s.tasks, viewId: null, fieldIds: [field] }, [create(s.log, {})], 'Runs');
  await s.automation({ type: 'recordCreated', tableId: s.tasks }, [script('record.getCellValue("Watched")')], 'Guess');
  await s.recordRule('guest', s.tasks, when(field, 'gt', 1));
  const change = async (more: object): Promise<string[]> => (await s.must('ada', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${field}`, { field: more, dryRun: true })).warnings;
  const automations = (advice: string) => [`The automation “Runs” uses this. ${advice}`, 'The automation “Still a draft” uses this in a draft, or while switched off.'];
  expect((await s.must('ada', 'GET', `${s.inBase}/uses?id=${field}`)).warnings).toEqual([
    'The fields “Reader A”, “Reader B” use this. Afterwards they stop working or show something else.', 'The view “Many” uses this. Afterwards it shows something else.',
    'An access rule names this. Check afterwards who sees what.', ...automations('It will fail or no longer start.'),
    'The automation “Guess” may use this: its name stands in a script. Check the script.',
  ]);
  expect(await change({ type: 'text', options: {} })).toEqual(expect.arrayContaining([...automations('Check whether it still does what you want.'), 'The automation “Guess” may use this: its name stands in a script. Check the script.']));
  expect(await change({ name: 'Seen' })).toEqual(['The automation “Guess” may use this: the old name stands in a script. Check the script.']);
  const { usedBy, mayUse } = await ask(field);
  expect(lines(usedBy)).toEqual(['field Reader A: formula', 'field Reader B: formula', 'view Many: condition', 'automation Still a draft: draft: trigger trigger', 'automation Runs: both: trigger trigger', 'rule user guest: records']);
  expect(lines(mayUse)).toEqual(['automation Guess: both: 1 scriptName']);
  expect([reader.length, (id as Id<'automation'>).startsWith('wfl')]).toEqual([2, true]);
});

it('finds a name in a script whatever signs it has', async () => {
  const name = 'Größe "L" & \\ it\'s 🙂';
  const field = await number(name);
  await s.automation({ type: 'recordCreated', tableId: s.tasks }, [script(`record.getCellValue(${JSON.stringify(name)})`)], 'Odd name');
  expect(lines((await ask(field)).mayUse)).toEqual(['automation Odd name: both: 1 scriptName']);
});
