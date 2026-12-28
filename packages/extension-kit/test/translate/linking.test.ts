import { runInNewContext } from 'node:vm';
import { expect, test } from 'vitest';
import type { Linked } from '../../src/builtIn.ts';
import { work } from '../../src/translate/work.ts';
import type { Problem } from '../../src/translate/problems.ts';
import { extension } from './files.ts';

type Module = (require: (name: string) => unknown, module: { exports: unknown }, exports: unknown) => void;
/** Runs what came out, in a way as simple as possible. Only for the invented files of these tests. */
async function run(files: Record<string, string>): Promise<{ start: unknown; code: string; head: Linked; loaded: string[] }> {
  const made = await work(extension(files));
  if (!made.ok) throw new Error(JSON.stringify(made.problems));
  let given: [Linked, Module[]] | undefined;
  runInNewContext(made.code, { sharetableStart: (head: Linked, modules: Module[]) => { given = [head, modules]; } });
  if (!given) throw new Error('It did not call the start');
  const [head, modules] = given;
  const loaded: string[] = [];
  const done = new Map<number, { exports: unknown }>();
  const load = (index: number): unknown => {
    const known = done.get(index);
    if (known) return known.exports;
    const module = { exports: {} as unknown };
    done.set(index, module);
    loaded.push(head.files[index] ?? '');
    const names = new Map(head.imports[index]);
    modules[index]?.((name) => { const target = names.get(name); if (target === undefined) throw new Error(`not linked: ${name}`); return target < 0 ? { jsx: () => 'drawn', builtIn: target } : load(target); }, module, module.exports);
    return module.exports;
  };
  return { start: load(head.start), code: made.code, head, loaded };
}
const problemsOf = async (files: Record<string, string>): Promise<Problem[]> => { const made = await work(extension(files)); return made.ok ? [] : made.problems; };

test('files find each other, whatever way they are written', async () => {
  const { start, loaded } = await run({
    'App.tsx': "import { a } from './parts/a';\nimport b, * as all from './parts/b.js';\nimport data from './data.json';\nimport drawing from './mark.svg';\nimport './look.css';\nexport { c } from './parts';\nexport default [a, b, all.two, data.n, drawing];",
    'parts/a.ts': "import type { Nothing } from './missing';\nimport { base } from '../base';\nexport const a: number = base + 1;", 'base.js': 'exports.base = 10;',
    'parts/b.ts': 'export default 2; export const two = 22;', 'parts/index.ts': 'export const c = 3;', 'data.json': '{ "n": 5, "__proto__": { "x": 1 } }', 'mark.svg': '<svg xmlns="x">é</svg>', 'look.css': '.x { color: red }', 'unused.ts': 'export const never = 1;',
  });
  expect((start as { default: unknown }).default).toEqual([11, 2, 22, 5, 'data:image/svg+xml,%3Csvg%20xmlns%3D%22x%22%3E%C3%A9%3C%2Fsvg%3E']);
  expect((start as { c: unknown }).c).toBe(3);
  expect(loaded).not.toContain('unused.ts');
});
test('two files that import each other', async () => {
  const { start } = await run({ 'App.tsx': "import { two } from './b';\nexport const one = 1;\nexport default () => two();", 'b.ts': "import { one } from './App';\nexport const two = () => one + 1;" });
  expect((start as { default: () => number }).default()).toBe(2);
});
test('each line of a file can be found in the script', async () => {
  const { code, head } = await run({ 'App.tsx': "import { x } from './far';\n\nexport default x;", 'far.ts': '// one\n/* two\nthree */\nexport const x = `a\nb`;\nexport const marked = 1; // no end of line after this' });
  const lines = code.split('\n');
  const at = (file: string, line: number): string | undefined => lines[(head.lines[head.files.indexOf(file)] ?? 0) - 1 + line - 1];
  expect(at('far.ts', 6)).toContain('marked = 1');
  expect(at('App.tsx', 3)).toContain('exports. default = _far.x');
});
test('a library that was bundled before keeps its own require', async () => {
  const lib = `(function (list) {
    function load(i) { var m = { exports: {} }; list[i](function (n) { return load(n === './inner' ? 1 : 0); }, m, m.exports); return m.exports; }
    module.exports = load(0);
  })([function (require, module, exports) { module.exports = { value: require('./inner') }; }, function (require, module, exports) { module.exports = 7; }]);`;
  const { start } = await run({ 'App.tsx': "import lib from './lib.js';\nexport default lib.value;", 'lib.js': lib });
  expect((start as { default: unknown }).default).toBe(7);
});

test.each([
  ['a package', "\nexport { x } from 'lodash';", 2, /"lodash" is not there/], ['something of Node', "export { x } from 'node:fs';", 1, /is not there/], ['an address', "export { x } from 'https://evil.test/x.js';", 1, /is not there/],
  ['react-dom', "export { x } from 'react-dom';", 1, /is not there/], ['a name that every object has', "export { x } from 'constructor';", 1, /is not there/], ['a way up', "export { x } from '../../secret';", 1, /outside/], ['a way up in the middle', "export { x } from './a/../../x';", 1, /outside/],
  ['a file that is missing', "const a = 1;\nconst b = 2;\nimport('./later');", 3, /no file/], ['require', "const x = 1;\nrequire('fs');", 2, /is not there/], ['a wrong sign', 'const a = 1;\nconst = 2;', 2, /Unexpected token/],
  ['a name twice', 'let a;\nlet a;', 2, /already been declared/], ['waiting at the top', '\n\nawait 1;', 3, /await/], ['the end of the function around it', "}); alert(1); (function () {", 1, /Unexpected/], ['a half string', "const a = 'x", 1, /Unterminated/],
])('says where: %s', async (_, text, line, why) => {
  const problems = await problemsOf({ 'part.ts': text });
  expect(problems).toEqual([{ file: 'part.ts', line, text: expect.stringMatching(why) as string }]);
});
test('says everything that is wrong at once', async () => {
  const problems = await problemsOf({ 'a.ts': "import 'x';\nimport 'y';", 'b.ts': 'const', 'c.json': '{', 'd.css': '@plugin "x";', 'extension.json': '{\n"name": "x",\n"needs": { "tables": [{ "key": "Bad" }] } }' });
  expect(problems.map((problem) => `${problem.file}:${problem.line}`)).toEqual(expect.arrayContaining(['a.ts:1', 'a.ts:2', 'b.ts:1', 'c.json:0', 'd.css:1', 'extension.json:3']));
});
test('without a start or a manifest', async () => {
  expect(await work([])).toMatchObject({ ok: false, problems: [{ file: 'extension.json' }, { file: '', text: /App\.tsx/ }].map((one) => ({ file: one.file })) });
});
