import { describe, expect, it } from 'vitest';
import type { ExtensionFiles } from '@sharetable/shared';
import { textForAi } from '../../../src/extensions/workshop/files/aiText.ts';
import { nameIn, readAnswer } from '../../../src/extensions/workshop/files/answer.ts';
import { fileChanges, inOrder, pathProblem, withFiles } from '../../../src/extensions/workshop/files/paths.ts';
import { savedNeeds } from '../../../src/extensions/workshop/files/savedNeeds.ts';
import { EXAMPLE_FILES } from '../../../src/extensions/workshop/files/startFiles.ts';
import { needs, TASKS } from '../needs.ts';

const block = (text: string, info = 'tsx', fence = '```') => `${fence}${info}\n${text}\n${fence}`;
const found = (text: string): Record<string, string> => Object.fromEntries(readAnswer(text).files.map(({ path, text: inside }) => [path, inside]));

describe('files in the answer of an AI', () => {
  it.each([
    ['a line before', `App.tsx\n\n${block('one')}`], ['bold', `**App.tsx**\n${block('one')}`], ['a heading with words', `### 2. \`App.tsx\` (new)\n\n${block('one')}`], ['the line of the block', block('one', 'tsx title="App.tsx"')],
    ['a comment inside', block('// App.tsx\none')], ['both', `App.tsx\n${block('// App.tsx\none')}`], ['a path from here', `./App.tsx:\n${block('one')}`], ['lines from Windows', `App.tsx\r\n\r\n${block('one').replaceAll('\n', '\r\n')}`],
  ])('are found by %s', (_how, text) => { expect(found(text)).toEqual({ 'App.tsx': 'one\n' }); });
  it('are taken whole, also with blocks inside, and the last one counts', () => {
    expect(found(`App.tsx\n${block('one')}\nBetter:\n\nApp.tsx\n${block(`two\n${block('inside', 'js')}\nthree`, 'tsx', '````')}`)).toEqual({ 'App.tsx': 'two\n```js\ninside\n```\nthree\n' });
  });
  it('are not guessed: what says nothing about its place is counted and left out', () => {
    expect(readAnswer(`Run this:\n${block('npm run build', 'sh')}\nApp.tsx and Card.tsx belong together:\n${block('one')}`)).toMatchObject({ files: [], unnamed: 2 });
    expect(found(`This says what it needs:\n${block('{ "name": "Board", "needs": {} }', 'json')}`)).toHaveProperty(['extension.json']);
  });
  it('never lead out of the extension', () => {
    expect(found(`../../server/App.tsx\n${block('one')}`)).not.toHaveProperty(['../../server/App.tsx']);
    expect(Object.keys(found(`.hidden/App.tsx\n${block('one')}`)).filter((path) => path.startsWith('.'))).toEqual([]);
  });
  it('are named if something was left out', () => {
    expect(readAnswer(`App.tsx\n${block('one\n// ... rest of the code stays the same')}\nCard.tsx\n${block('const all = [...rest];')}`).cut).toEqual(['App.tsx']);
  });
});

describe('what an AI is given', () => {
  const files: ExtensionFiles = [{ path: 'App.tsx', text: 'const marks = "```";\n' }, { path: 'extension.json', text: '{}' }];
  it('has the wish, the guide, the types and every file, and comes back as it was', () => {
    const text = textForAi(files, 'A calendar');
    for (const part of ['A calendar', 'useRecords', 'declare module', 'extension.json']) expect(text).toContain(part);
    const ours = text.slice(text.indexOf('# The files as they are now'));
    expect(found(ours)).toEqual({ 'App.tsx': 'const marks = "```";\n', 'extension.json': '{}\n' });
  });
});

describe('the files of an extension', () => {
  it('are changed without losing others, whatever the letters', () => {
    const before = [{ path: 'App.tsx', text: 'a' }, { path: 'Card.tsx', text: 'b' }];
    expect(withFiles(before, [{ path: 'app.tsx', text: 'c' }, { path: 'New.tsx', text: 'd' }])).toEqual([{ path: 'App.tsx', text: 'c' }, { path: 'Card.tsx', text: 'b' }, { path: 'New.tsx', text: 'd' }]);
    expect(fileChanges(before, [{ path: 'App.tsx', text: 'c' }, { path: 'New.tsx', text: 'd' }])).toEqual({ added: ['New.tsx'], changed: ['App.tsx'], gone: ['Card.tsx'] });
  });
  it('have names that the server takes, each once', () => {
    const before = [{ path: 'App.tsx', text: '' }];
    expect(pathProblem('parts/Card.tsx', before)).toBeNull();
    for (const path of ['../a.tsx', 'a.exe', '/a.tsx', '.env.json', '']) expect(pathProblem(path, before)).toMatch(/looks like/);
    expect(pathProblem('app.tsx', before)).toMatch(/already/);
    expect(pathProblem('app.tsx', before, 'App.tsx')).toBeNull();
    expect(inOrder([{ path: 'a.css', text: '' }, { path: 'App.tsx', text: '' }, { path: 'extension.json', text: '' }]).map(({ path }) => path)).toEqual(['extension.json', 'App.tsx', 'a.css']);
  });
  it('say what they need as the server reads it', () => {
    const manifest = needs([TASKS], [{ key: 'days', label: 'Days', type: 'number', default: 3 }]);
    const text = JSON.stringify({ name: 'Board', needs: { tables: [TASKS], settings: [{ key: 'days', label: 'Days', type: 'number', default: 3 }] } });
    const read = savedNeeds([{ path: 'extension.json', text }]);
    expect(read?.tables.map(({ key, may, fields }) => ({ key, may, fields: fields.map((one) => ({ ...one, types: one.types.toSorted() })) }))).toEqual(manifest.needs.tables.map(({ key, may, fields }) => ({ key, may, fields: fields.map((one) => ({ ...one, types: one.types.toSorted() })) })));
    expect(savedNeeds([{ path: 'extension.json', text: '{ "name": ' }])).toBeNull();
    expect(savedNeeds([])).toBeNull();
  });
  it('of the dashboard for clients are all in the app', () => {
    const folder = Object.keys(import.meta.glob('../../../../extension-kit/examples/client-dashboard/*')).map((path) => path.split('/').at(-1));
    expect(folder.length).toBeGreaterThan(5);
    expect(EXAMPLE_FILES.client.map(({ path }) => path).sort()).toEqual(folder.sort());
  });
  it('of the examples are complete', () => {
    for (const files of Object.values(EXAMPLE_FILES)) { expect(nameIn(files)).not.toBeNull(); expect(savedNeeds(files)?.tables.length).toBeGreaterThan(0); expect(files.some(({ path }) => path === 'App.tsx')).toBe(true); }
  });
});
