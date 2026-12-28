import { expect, test } from 'vitest';
import type { ExtensionFile } from '@sharetable/shared';
import { translate } from '../../src/translate/translate.ts';
import { MANIFEST, extension } from './files.ts';

test('a thread gives the same as the work itself', async () => {
  const made = await translate(extension({}));
  expect(made).toMatchObject({ ok: true, manifest: { name: 'List of tasks', description: '', needs: { tables: [{ key: 'tasks', may: ['create', 'update'] }] } } });
});
test('the code is never run', async () => {
  const mark = `never-${process.pid}`;
  const made = await translate(extension({ 'App.tsx': `globalThis.process?.stdout.write('${mark}'); throw new Error('${mark}'); export default 1;`, 'b.js': 'while (true) {}', 'c.json': '{"toJSON":1}' }));
  expect(made.ok).toBe(true);
});
test.each<[string, string, string]>([
  ['open brackets', 'a.ts', '('.repeat(200_000)], ['lists in lists', 'a.ts', `x = ${'['.repeat(100_000)}${']'.repeat(100_000)}`], ['elements in elements', 'a.tsx', `x = ${'<a>'.repeat(50_000)}`], ['types in types', 'a.ts', `type A = ${'Array<'.repeat(50_000)}`],
  ['templates in templates', 'a.ts', '`${'.repeat(50_000)], ['blocks in blocks', 'a.css', `${'.a{'.repeat(50_000)}`], ['JSON in JSON', 'a.json', '['.repeat(500_000)], ['a pattern that never ends', 'a.ts', `export const x = /(a+)+$/.test('${'a'.repeat(5000)}!');`],
  ['a long line of arrows', 'a.ts', '(a)=>'.repeat(100_000)], ['less than', 'a.ts', 'a<'.repeat(100_000)], ['a manifest full of brackets', 'extension.json', '{"needs":'.repeat(100_000)],
])('ends soon, one way or another: %s', async (_, path, text) => {
  const started = Date.now();
  const made = await translate(extension({ [path]: text }), { timeoutMs: 3000 });
  expect(Date.now() - started).toBeLessThan(6000);
  if (!made.ok) for (const problem of made.problems) expect(problem.text.length).toBeLessThanOrEqual(1000);
}, 20_000);
test('a style sheet that would never end is ended', async () => {
  const made = await translate(extension({ 'a.css': '@source inline("p-{1..99999999}{1..99999999}");' }), { timeoutMs: 1500, memoryMb: 64 });
  expect(made).toMatchObject({ ok: false, problems: [{ text: /took longer|too much memory|can not be translated/ }].map(() => ({ line: 0 })) });
});
test('the time has a limit', async () => {
  // Starting the thread alone takes longer than this.
  expect(await translate(extension({}), { timeoutMs: 1 })).toEqual({ ok: false, problems: [{ file: '', line: 0, text: 'Translating took longer than 0.001 seconds' }] });
});
test('the server goes on while a thread is busy', async () => {
  let turns = 0;
  const timer = setInterval(() => { turns += 1; }, 20);
  await translate(extension({ 'a.css': '@source inline("p-{1..99999999}");' }), { timeoutMs: 1000, memoryMb: 512 });
  clearInterval(timer);
  // If it waited, there would be one at most. On a quiet computer there are about 50.
  expect(turns).toBeGreaterThan(5);
});

const refused = async (files: ExtensionFile[]): Promise<string[]> => { const made = await translate(files); return made.ok ? [] : made.problems.map((problem) => problem.text); };
test.each(['../App.tsx', '/App.tsx', 'a/../b.ts', './a.ts', 'C:/a.ts', 'a\\b.ts', '.env.ts', 'a//b.ts', 'a.exe', 'a.ts\n', 'a.ts\0.ts', 'ä.ts', `${'a'.repeat(300)}.ts`, 'a.html', '__proto__'])('refuses the path %j', async (path) => {
  expect((await refused(extension({ [path === '__proto__' ? 'x' : path]: '' }).map((file) => (file.path === 'x' ? { ...file, path } : file)))).length).toBeGreaterThan(0);
});
test('names that every object has are names like any other for files, and refused as keys', async () => {
  expect(await refused(extension({ '__proto__.ts': 'export const a = 1;', 'constructor.ts': "export * from './__proto__';", 'App.tsx': "import { a } from './constructor';\nexport default a;" }))).toEqual([]);
  for (const key of ['__proto__', 'constructor', 'toString']) {
    const text = JSON.stringify(MANIFEST).replace('"key":"tasks"', `"key":"${key}"`);
    expect((await refused(extension({ 'extension.json': text }))).length, key).toBeGreaterThan(0);
  }
  expect((await refused(extension({ 'extension.json': '{"name":"x","__proto__":{"needs":1}}' }))).length).toBeGreaterThan(0);
  expect(({} as Record<string, unknown>)['needs']).toBeUndefined();
});
test('too many files, too large, or one twice', async () => {
  expect(await refused(extension(Object.fromEntries(Array.from({ length: 99 }, (_, index) => [`f${index}.ts`, '']))))).toHaveLength(1);
  expect((await refused(extension({ 'a.ts': `//${'é'.repeat(1_000_000)}` })))[0]).toMatch(/2 MB/);
  expect((await refused(extension({ 'app.tsx': '' })))[0]).toMatch(/two files/);
});
