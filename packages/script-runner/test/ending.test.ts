import { afterEach, describe, expect, it } from 'vitest';
import { record } from './support/data.ts';
import { endRunners, runScript } from './support/server.ts';

afterEach(endRunners);
const later = <T>(value: T, ms = 60): Promise<T> => new Promise((resolve) => { setTimeout(() => { resolve(value); }, ms); });

describe('where an error happened', () => {
  const CASES: [what: string, code: string, name: string, message: string, line: number | null, column: number | null][] = [
    ['thrown at the top', '\n  throw new RangeError("mine")', 'RangeError', 'mine', 2, 9],
    ['on the first line', 'null.x', 'TypeError', 'Cannot read properties of null (reading \'x\')', 1, 6],
    ['in a function', 'function deep() {\n    missing();\n}\n[1].forEach(deep);', 'ReferenceError', 'missing is not defined', 2, 5],
    ['in our function', 'const a = 1;\n\nbase.getTable("Tsks");', 'Error', 'This base has no table "Tsks". Did you mean "Tasks"?', 3, 6],
    ['in a new', '\nnew URL("nothing")', 'TypeError', 'Invalid URL', 2, 1],
    ['in an answer of the server', 'const table = base.getTable("Tasks");\nawait table\n  .updateRecordAsync("rec1", { Name: "x" });', 'Error', 'no', 3, 4],
    ['of the grammar', 'const a = 1;\nconst b = ;', 'SyntaxError', 'Unexpected token \';\'', 2, 11],
    ['of the grammar at the end', 'if (true) {', 'SyntaxError', 'Unexpected token \')\'', 2, 2],
    ['two of a name', 'let a = 1;\nlet a = 2;', 'SyntaxError', 'Identifier \'a\' has already been declared', 2, 5],
    ['an import', 'import x from "y";', 'SyntaxError', 'Modules are not there: a script has no import and no export', 1, 1],
    ['an own class', 'class Mine extends Error { name = "Mine" }\nthrow new Mine("own");', 'Mine', 'own', 2, 7],
    ['a text', 'throw "only text"', 'Error', 'only text', null, null],
    ['an object', 'throw { code: 5 }', 'Error', '{ code: 5 }', null, null],
    ['nothing', 'throw undefined', 'Error', 'undefined', null, null],
    ['a trap', 'throw { get message() { throw 1; }, get name() { for (const a of [1]) throw 2; } }', 'Error', '{ message: [Getter], name: [Getter] }', null, null],
    ['in a timer', 'setTimeout(() => {\n  null.x;\n}, 5);\nawait new Promise(() => {});', 'TypeError', 'Cannot read properties of null (reading \'x\')', 2, 8],
    ['in a promise that nobody awaits', 'const work = async () => {\n  throw new TypeError("lost");\n};\nwork();\nawait new Promise(() => {});', 'TypeError', 'lost', 2, 9],
    ['in a promise when the code is over', 'const work = async () => {\n  throw new Error("late");\n};\nwork();', 'Error', 'late', 2, 9],
    ['in a call that nobody awaits', '\nbase.getTable("Tasks").updateRecordAsync("rec1", {});', 'Error', 'no', 2, 24],
    ['too deep', 'const again = () => again();\nagain();', 'RangeError', 'Maximum call stack size exceeded', 1, 21],
  ];
  it.each(CASES)('%s', async (_, code, name, message, line, column) => {
    const run = await runScript(code, { updateRecords: async () => { await later(null, 10); throw new Error('no'); } });
    expect(run.error).toEqual({ name, message, line, column });
    expect(run.code).toBe(0);
  });
  it('an error that is caught, also later, is none', async () => {
    const run = await runScript(`
      const failing = Promise.reject(new Error('a')); failing.catch(() => {});
      try { null.x; } catch {}
      await base.getTable('Nothing').selectRecordsAsync().catch(() => {}); `.replace(/await base.*/, 'await base.getTable("Tasks").selectRecordAsync().catch((error) => { console.log(error.message); });'));
    expect(run.error).toBeNull();
    expect(run.logs).toEqual(['A record or its ID is needed here']);
  });
});

describe('the code of the step', () => {
  it('is the body of a function: return ends it, and it is not strict', async () => {
    const run = await runScript('undeclared = 5; console.log(undeclared, typeof arguments, 010); if (undeclared) return "not an output";\nconsole.log("never"); // the end');
    expect(run).toMatchObject({ error: null, logs: ['5 object 8'], outputs: {} });
  });
  it('can hold everything back with a timer', async () => {
    const run = await runScript(`
      const said = []; const say = (text) => () => said.push(text);
      // Far apart, because a busy computer can stand still between two of these lines.
      const last = new Promise((resolve) => setTimeout(() => { said.push('last'); resolve(); }, 1200)); setTimeout((a, b) => said.push(a + b), 600, 'a', 'b'); setTimeout(() => { said.push('first'); Promise.resolve().then(say('its promise')); }, 1); setTimeout(say('second'), 1);
      const stopped = setTimeout(say('stopped'), 5); clearTimeout(stopped); clearTimeout(undefined); clearInterval(12345);
      let count = 0; const three = new Promise((resolve) => { const every = setInterval(() => { count += 1; if (count === 3) { clearInterval(every); resolve(); } }, 2); });
      await last; await three; await new Promise((resolve) => setTimeout(resolve, 30));
      output.set('said', said); output.set('count', count);
      setTimeout(() => console.log('never'), 50); setInterval(() => {}, 1);`);
    expect(run).toMatchObject({ error: null, logs: [], outputs: { said: ['first', 'its promise', 'second', 'ab', 'last'], count: 3 } });
  });
  it('is over only when calls that nobody awaited are answered, also those that follow from them', async () => {
    const run = await runScript(`
      const table = base.getTable('Tasks');
      async function main() {
        const { records } = await table.selectRecordsAsync();
        const made = await table.createRecordAsync({ Name: records[0].name });
        console.log('made', made);
      }
      main();
      console.log('code over');`, { selectRecords: () => later([record('One')]), createRecords: () => later(['rec5']) });
    expect(run).toMatchObject({ error: null, logs: ['code over', 'made rec5'] });
    expect(run.calls).toHaveLength(2);
  });
  it('after an error nothing more is sent', async () => {
    const run = await runScript(`
      const table = base.getTable('Tasks');
      table.updateRecordAsync('rec1', {}).then(() => table.deleteRecordAsync('rec1'));
      throw new Error('stop');`, { updateRecords: () => later(null) });
    expect(run.error?.message).toBe('stop');
    expect(run.calls).toHaveLength(1);
  });
});
