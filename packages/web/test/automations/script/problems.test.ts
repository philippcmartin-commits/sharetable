import { describe, expect, it } from 'vitest';
import { closest } from '../../../src/automations/script/code/world.ts';
import { problemsIn } from '../../../src/automations/script/code/problems.ts';
import { reading, seen, world } from './world.ts';

const TABLE = 'const t = base.getTable(\'Projects\');\n';
const fixed = (code: string): string => {
  const one = problemsIn(reading(code)).find(({ fix }) => fix);
  return one?.fix ? code.slice(0, one.from) + one.fix.insert + code.slice(one.to) : code;
};

describe('a script without mistakes', () => {
  it.each([
    [`const { recordId } = input.config();
      ${TABLE}const query = await t.selectRecordsAsync({ fields: ['Title', 'Budget'], sorts: [{ field: 'Due', direction: 'desc' }] });
      let sum = 0;
      for (const record of query.records) { if (record.id !== recordId) sum += record.getCellValue('Budget') ?? 0; }
      const updates = query.records.map((record) => ({ id: record.id, fields: { Title: record.name.trim(), 'fldPaid': true } }));
      while (updates.length > 0) await t.updateRecordsAsync(updates.splice(0, 50));
      output.set('total', sum);`],
    ['const answer = await fetch(\'https://example.com/mail\', { method: \'POST\', headers: { Authorization: `Bearer ${input.secret(\'MAIL_KEY\')}` }, body: JSON.stringify({ fields: { Nothing: 1 } }) });'],
    ['async function main() { return 5; }\nmain();\nreturn;'], ['const process = 1; console.log(process, typeof window);'], [''], ['// only a comment'],
    ['const a = { window: 1, ...input.config() }; a.window += 1; label: for (const x of []) continue label;'],
    ['const s = { b: 1 }; s.anything; `${s.b} text`; /re[g(]ex/.test(\'(\'); base.getTable(name + \'x\'); base.getTable(`${name}`);'],
  ])('%s', (code) => { expect(seen(code)).toEqual([]); });
});

describe('names that don\'t exist', () => {
  it.each([
    ['base.getTable(\'Projcts\')', ['error: \'Projcts\': This base has no table "Projcts".']],
    ['base.getTable(\'projects\')', ['error: \'projects\': This base has no table "projects".']],
    ['base.getTable(\'tblNowhere\')', ['error: \'tblNowhere\': This base has no table "tblNowhere".']],
    [`${TABLE}t.getField('City')`, ['error: \'City\': The table "Projects" has no field "City".']],
    [`${TABLE}t.getView('By city')`, ['error: \'By city\': The table "Projects" has no view "By city".']],
    [`${TABLE}t.selectRecordsAsync({ fields: ['Title', 'Tilte'], sorts: [{ field: 'Date' }] })`,
      ['error: \'Tilte\': The table "Projects" has no field "Tilte".', 'error: \'Date\': The table "Projects" has no field "Date".']],
    [`${TABLE}t.createRecordAsync({ Titel: 'A', 'Budget': 1 })`, ['error: Titel: The table "Projects" has no field "Titel".']],
    [`${TABLE}for (const r of (await t.selectRecordsAsync()).records) r.getCellValue('City')`, ['error: \'City\': The table "Projects" has no field "City".']],
    // Not clear which table: only what no table has is wrong.
    ['base.getTable(x).getField(\'City\')', []], ['base.getTable(x).getField(\'Colour\')', ['error: \'Colour\': No table has a field "Colour".']],
    ['input.secret(\'OTHER\')', ['error: \'OTHER\': This step has no secret "OTHER".']],
    ['const c = input.config(); c.nota; c[\'who\']; c.toString()',
      ['warning: nota: This step has no input "nota", so this is undefined.', 'warning: \'who\': This step has no input "who", so this is undefined.']],
    ['const { note, who, more = 5 } = input.config()', ['warning: who: This step has no input "who", so this is undefined.']],
    ['base.getTable(\'\')', ['warning: \'\': The name is missing here.']],
    ['output.set(\'sum\', 1)', ['hint: \'sum\': The step doesn\'t declare an output "sum", so later steps can\'t use it.']],
  ])('%s', (code, problems) => { expect(seen(code)).toEqual(problems); });
  it('can be put right with one press, with the quotes that are there', () => {
    expect(fixed('base.getTable("Projcts")')).toBe('base.getTable("Projects")');
    expect(fixed(`${TABLE}t.createRecordAsync({ Titel: 1 })`)).toBe(`${TABLE}t.createRecordAsync({ 'Title': 1 })`);
    expect(fixed('base.getTabel(\'Projects\')')).toBe('base.getTable(\'Projects\')');
    expect(fixed('base.getTable(\'Weather\')')).toBe('base.getTable(\'Weather\')');
  });
  it('and a similar one is only named if it is close enough', () => {
    expect(closest('Titel', ['Status', 'Title'])).toBe('Title');
    expect(closest('budget', ['Budget (EUR)', 'Due'])).toBe('Budget (EUR)');
    expect(closest('Name', ['Paid', 'Due'])).toBeNull();
    expect(closest('', ['Paid'])).toBeNull();
  });
});

it.each(['Client city', 'Go'])('writing to "%s", which the server fills, is an error, and reading it is none', (name) => {
  expect(seen(`${TABLE}t.updateRecordAsync(x, { '${name}': 1 })`)).toEqual([`error: '${name}': "${name}" is filled by the server, so a script can't write to it.`]);
  expect(seen(`${TABLE}t.selectRecordsAsync({ fields: ['${name}'] })`)).toEqual([]);
});

describe('what isn\'t there', () => {
  it.each([
    ['const fs = require(\'fs\')', ['error: require: require isn\'t there.']], ['process.env.KEY', ['error: process: process isn\'t there.']],
      ['window.alert(1)', ['error: window: window isn\'t there.']],
    ['import a from \'b\'', ['error: import: A script can\'t load modules, so there is no import and no export.']],
      ['await import(\'b\')', ['error: import: A script can\'t load modules, so there is no import and no export.']],
    ['input.textAsync(\'Name\')', ['error: textAsync: textAsync isn\'t there.']], ['output.markdown(\'x\')', ['error: markdown: markdown isn\'t there.']],
    [`${TABLE}t.selectRecords()`, ['warning: selectRecords: There is no selectRecords here.']],
    ['let a: number = 1', ['error: : number: Scripts are JavaScript.']],
  ])('%s', (code, problems) => { expect(seen(code)).toEqual(problems); });
});

describe('waiting', () => {
  it.each([
    [`${TABLE}const q = t.selectRecordsAsync(); q.records`, ['warning: records: This isn\'t there yet: put await in front of what comes before .records, in brackets.']],
    [`${TABLE}await t.selectRecordsAsync().records`, ['warning: records: This isn\'t there yet: put await in front of what comes before .records, in brackets.']],
    [`${TABLE}const { records } = t.selectRecordsAsync();`, ['warning: records: This isn\'t there yet: put await after the equals sign.']],
    [`${TABLE}t.selectRecordsAsync().then((q) => q.records)`, []],
    ['[1].forEach((x) => { await fetch(x); })', ['error: await: await only works in a function that has async in front of it']],
    ['[1].forEach(async (x) => { await fetch(x); })', []],
  ])('%s', (code, problems) => { expect(seen(code)).toEqual(problems); });
});

describe('half-written code has one message about the grammar, at a place that helps', () => {
  it.each([
    ['base.', ['error: .: Something is missing after this']], ['foo(1, 2', ['error: (: This ( is never closed']], ['if (a { b }', ['error: (: This ( is never closed']],
    ['const a = \'abc\nlet b = 1;', ['error: \'abc: This text has no closing \'']], ['foo())', ['error: ): This ) closes nothing']],
    ['function a() { if (x) { b();\n}\n\nfoo([1, 2);', ['error: [: This [ is never closed']], ['const = 5', ['error: =: This doesn\'t fit here.']],
    ['for (const a of b) {\n  c({ d: 1 });', ['error: {: This { is never closed']],
  ])('%s', (code, problems) => { expect(seen(code)).toEqual(problems); });
  it('and names in the rest of the code are looked at all the same', () => { expect(seen('base.getTable(\'Nothing\');\nfoo(')).toHaveLength(2); });
  it('a text that isn\'t finished is no wrong name yet', () => { expect(seen('base.getTable(\'Proj')).toEqual(['error: \'Proj: This text has no closing \'']); });
});

it('more characters than can be saved are a problem', () => { expect(seen(`//${'x'.repeat(500_000)}`)).toEqual(['error: /: This has 500,002 characters.']); });

it('2,000 lines take no longer to understand than to parse a few times, so nothing in it is slow with the length', async () => {
  const { offersAt } = await import('../../../src/automations/script/code/offers.ts');
  const block = `async function part_N(list) {
  const table = base.getTable('Projects');
  const query = await table.selectRecordsAsync({ fields: ['Title', 'Budget', 'Status'], sorts: [{ field: 'Due' }] });
  const updates = [];
  for (const record of query.records) {
    const { note } = input.config();
    if (record.getCellValue('Budget') > 100 && record.getCellValueAsString('Status') !== 'Done') {
      updates.push({ id: record.id, fields: { 'Title': \`\${record.name} \${note}\`, 'Paid': false } });
    }
  }
  while (updates.length > 0) await table.updateRecordsAsync(updates.splice(0, 50));
  console.log(\`\${query.records.length} records in \${table.name}\`, list.map((one) => one.id).join(', '));
}
`;
  const code = `${Array.from({ length: 154 }, (_, index) => block.replace('_N', `_${index}`)).join('')}base.getTable('Clients')`;
  expect(code.split('\n').length).toBeGreaterThan(2000);
  const { tree } = reading(code);
  const { Reading } = await import('../../../src/automations/script/code/Reading.ts');
  const time = (work: () => void): number => Math.min(...Array.from({ length: 6 }, () => { const began = performance.now(); work(); return performance.now() - began; }));
  const [forProblems, forOffers] = [time(() => { expect(problemsIn(new Reading(tree, code, world))).toEqual([]); }),
    time(() => { expect(offersAt(new Reading(tree, code, world), code.length - 2, false)?.offers).toHaveLength(2); })];
  // Milliseconds say nothing while other tests run beside this one, so parsing the same code is the measure. Alone it was 28 ms and 8 ms.
  expect(forProblems + forOffers).toBeLessThan(3 * time(() => { reading(code); }));
});
it('a key that sets what an object inherits from instead of a field is wrong, with quotes too', () => {
  expect(fixed(`${TABLE}t.createRecordAsync({ __proto__: 'a' })`)).toBe(`${TABLE}t.createRecordAsync({ ['__proto__']: 'a' })`);
  expect(fixed(`${TABLE}t.createRecordAsync({ '__proto__': 'a' })`)).toBe(`${TABLE}t.createRecordAsync({ ['__proto__']: 'a' })`);
  expect(problemsIn(reading(`${TABLE}t.createRecordAsync({ ['__proto__']: 'a' })`))).toEqual([]);
});
