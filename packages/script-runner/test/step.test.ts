import { afterEach, expect, it } from 'vitest';
import { show } from '../src/inside/show.ts';
import { similar } from '../src/inside/names.ts';
import { endRunners, runScript, valueOf } from './support/server.ts';

afterEach(endRunners);

it('input.config gives the inputs, new each time', async () => {
  expect(await valueOf(`
    const first = input.config(); first.list.push(4); first.name = 'changed';
    const { name, list, nothing } = input.config();
    return [name, list, nothing === undefined, first.list instanceof Array];`, {}, { inputs: { name: 'Ana', list: [1, 2, 3] } })).toEqual(['Ana', [1, 2, 3], true, true]);
});
it('input.secret gives a secret at once, and also when it is awaited', async () => {
  const run = await runScript(`
    output.set('two', [input.secret('Mail key'), await input.secret('Mail key')]);
    for (const name of ['Mail Key', 'other', 'constructor']) try { input.secret(name); } catch (error) { console.log(error.message); }`, {}, { secrets: { 'Mail key': 'abc-123-def' } });
  expect(run.outputs).toEqual({ two: ['abc-123-def', 'abc-123-def'] });
  expect(run.logs).toEqual(['This step has no secret "Mail Key". Add it to the step first. Did you mean "Mail key"?',
    'This step has no secret "other". Add it to the step first.', 'This step has no secret "constructor". Add it to the step first.']);
});
it('output.set takes what JSON can hold and refuses the rest', async () => {
  const run = await runScript(`
    const table = base.getTable('Tasks');
    output.set('all', { a: [1, 'x', null, true, { b: undefined }], date: new Date(0), table, url: new URL('https://a.b/'), ['__proto__']: 1 });
    output.set('zero', 0);
    for (const value of [undefined, () => 1, NaN, new Map()]) try { output.set('bad', value); } catch (error) { console.log(error.message); }
    try { output.set('', 1); } catch (error) { console.log(error.message); }`);
  expect(run.error).toBeNull();
  expect(run.outputs['zero']).toBe(0);
  expect(JSON.stringify(run.outputs['all'])).toBe('{"a":[1,"x",null,true,{}],"date":"1970-01-01T00:00:00.000Z","table":{"id":"tblTasks000000000","name":"Tasks"},"url":"https://a.b/","__proto__":1}');
  expect(run.logs).toEqual(['undefined can\'t be sent or saved. Use null for "nothing".', 'a function can\'t be sent or saved', 'NaN or Infinity can\'t be sent or saved', 'a Map (use Object.fromEntries) can\'t be sent or saved']
    .map((text) => `output.set("bad"): ${text}`).concat(['output.set needs a name and a value']));
});
it('writes to the console on its level, several values in one line', async () => {
  const run = await runScript(`
    const round = { name: 'x' }; round.self = round;
    console.log('text', 1, null, undefined, true, [1, 'a'], round); console.info(); console.warn(new Date(0)); console.error(new TypeError('wrong')); console.debug(base.tables[0], base.tables[0].fields[0]);`);
  expect(run.levels).toEqual(['log', 'info', 'warn', 'error', 'log']);
  expect(run.logs).toEqual(['text 1 null undefined true [1, "a"] { name: "x", self: [Circular] }', '', '1970-01-01T00:00:00.000Z', 'TypeError: wrong\n    at script:3:126',
    'Table { id: "tblTasks000000000", name: "Tasks" } Field { id: "fldName0000000000", name: "Name", type: "singleLineText" }']);
});
it('what is left out says so in a sentence', async () => {
  const run = await runScript(`
    for (const run of [() => input.textAsync('Name?'), () => output.markdown('# Hi'), () => base.getTable('Tasks').createFieldAsync('x', 'number'), () => require('fs'), () => new FormData(), () => console.table([])]) {
      try { await run(); } catch (error) { console.log(error.message); }
    }
    input.buttonsAsync('Go?');`);
  expect(run.logs).toEqual([
    'input.textAsync isn\'t available here: nobody sits in front of a script. Give the step an input and read it with input.config().',
    'output.markdown isn\'t available here: a script has no page. Use console.log(), or output.set() for later steps.',
    'table.createFieldAsync isn\'t available here: a script can\'t change tables and fields.', 'require isn\'t available here: a script can\'t load modules.',
    'FormData isn\'t available here: fetch takes a text, URLSearchParams or bytes, and answers at once with everything.', 'console.table isn\'t available here: use console.log().',
  ]);
  expect(run.error).toMatchObject({ message: expect.stringContaining('input.buttonsAsync isn\'t available here'), line: 5, column: 11 });
});

it('shows values as people read them', () => {
  class Mine { a = 1; }
  expect([show('plain'), show(['a\nb']), show(-0), show(5n), show(Symbol('s')), show(() => 1), show(function named() { /* nothing */ }), show(new Mine()), show(Object.create(null)), show([]), show({}), show(/a+/g)])
    .toEqual(['plain', '["a\\nb"]', '-0', '5n', 'Symbol(s)', '[Function]', '[Function: named]', 'Mine { a: 1 }', '{}', '[]', '{}', '/a+/g']);
  expect(show(new Map<unknown, unknown>([['a', new Set([1])]]))).toBe('Map(1) { "a" => Set(1) { 1 } }');
  expect(show({ 'two words': 1, text: 'x'.repeat(80), list: [1, [2, [3, [4, [5, [6]]]]]] })).toBe(`{\n  "two words": 1,\n  text: "${'x'.repeat(80)}",\n  list: [1, [2, [3, [4, [Array]]]]]\n}`);
  expect(show(new Array(3))).toBe('[undefined, undefined, undefined]');
  expect(show(new Date(Number.NaN))).toBe('Invalid Date');
  const twice = { a: 1 };
  expect(show([twice, twice])).toBe('[{ a: 1 }, { a: 1 }]');
});
it('knows which names are near', () => {
  const names = ['Name', 'Due date', 'State', 'Größe', '✓'];
  expect(['name', 'Nmae', 'duedate', 'Dew date', 'Sttae', 'Grösse', 'Zebra', '', '✓✓'].map((asked) => similar(asked, names))).toEqual([
    ' Did you mean "Name"?', ' Did you mean "Name"?', ' Did you mean "Due date"?', ' Did you mean "Due date"?', ' Did you mean "State"?', ' Did you mean "Größe"?', '', '', '']);
});
