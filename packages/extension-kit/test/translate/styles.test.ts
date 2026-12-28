import { expect, test } from 'vitest';
import { classNamesIn } from '../../src/translate/classNames.ts';
import { stylesOf } from '../../src/translate/styles.ts';
import { extension } from './files.ts';

const css = async (files: Record<string, string>): Promise<string> => { const made = await stylesOf(extension(files)); if ('problems' in made) throw new Error(JSON.stringify(made.problems)); return made.css; };
const problems = async (text: string) => { const made = await stylesOf(extension({ 'a.css': '.fine { color: red }', 'look.css': text })); return 'problems' in made ? made.problems : []; };

test('classes from the code, with the own theme, utilities, layers and @apply', async () => {
  const made = await css({
    'App.tsx': 'const x = <a className={`bg-brand ${on ? "md:hover:p-4" : \'w-[calc(100%-2rem)]\'} dark:text-white`} />; const list = ["mt-3", "[&>p]:mb-1"]; const o = { "tab-4": true }; <p className="before:content-[\'x\'] data-[state=open]:flex -ml-2 bg-brand/50 grid-cols-[1fr_2fr]" />',
    'look.css': '@import "tailwindcss";\n@theme { --color-brand: #00aa77; }\n@utility tab-4 { tab-size: 4; }\n@layer components { .card { @apply rounded-lg p-2; } }',
  });
  for (const part of ['.bg-brand ', '.md\\:hover\\:p-4', '.w-\\[calc\\(100\\%-2rem\\)\\]', '.mt-3', '.\\[\\&\\>p\\]\\:mb-1', '.tab-4', '.card', '.data-\\[state\\=open\\]\\:flex', '.-ml-2', '.bg-brand\\/50', '.grid-cols-\\[1fr_2fr\\]', ".before\\:content-\\[\\'x\\'\\]"]) expect(made).toContain(part);
  expect(made).toContain('tab-size: 4');
  expect(made).toMatch(/\.dark\\:text-white:where\(\.dark, \.dark \*\) \{/);
  expect(made).not.toContain('prefers-color-scheme');
});
test('Tailwind is there without a style sheet, and only once with one', async () => {
  expect(await css({})).toContain('.p-4');
  expect((await css({ 'a.css': '@import "tailwindcss";' })).match(/@layer theme, base/g)).toHaveLength(1);
});
test.each([
  ['@import "tailwindcss";\n@plugin "./evil.js";', 2, /programs/], ['\n@config "./x.js";', 2, /programs/], ['@PLUGIN "x";', 1, /programs/], ['@import "./other.css";', 1, /Only @import/], ['@import url("https://evil.test/x.css");', 1, /Only @import/],
  ['@import "tailwindcss/plugin";', 1, /Only @import/], ['@import "https://evil.test/x.css";', 1, /Only @import/], ['@source "../../**";', 1, /@source inline/], ['@reference "../x.css";', 1, /@source inline/],
  ['.a { background: url(https://evil.test/x.png) }', 1, /network/], ['.a {\n background: url( "//evil.test/x" ) }', 2, /network/], ['.a { color: red', 1, /Missing closing/], ['.b {}\n.a { @apply nothing-like-this; }', 2, /nothing-like-this/],
])('refuses %j', async (text, line, why) => { expect(await problems(text)).toEqual(expect.arrayContaining([{ file: 'look.css', line, text: expect.stringMatching(why) as string }])); });
test('comments and pictures inside are no reason to refuse', async () => {
  expect(await problems('/* @plugin "x"; url(http://x) */ .a { background: url(data:image/png;base64,AA==) } .b { fill: url(#x) }')).toEqual([]);
});
test('nothing in the styles ends an element around them', async () => {
  const made = await css({ 'a.css': '.a::before { content: "</style><script>alert(1)</script><!--" }' });
  expect(made).not.toMatch(/<\/|<!--/);
  expect(made).toContain('content: "<\\/style><script>alert(1)<\\/script><\\!--"');
});
test('looking for classes takes time in proportion to the text', () => {
  const started = performance.now();
  for (const text of ['['.repeat(500_000), 'a['.repeat(250_000), '[&>'.repeat(170_000), 'a-'.repeat(250_000), `${'['.repeat(299)} `.repeat(2000)]) classNamesIn([text]);
  expect(performance.now() - started).toBeLessThan(8000);
});
