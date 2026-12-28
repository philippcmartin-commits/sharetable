import { formLists } from './formPage.ts';
import { TRANSLATED } from './lists.ts';

const nameOf = (list: string): string => list.replace(/[/-](\w)/g, (_, letter: string) => letter.toUpperCase());
const imports = (language: string, lists: readonly string[], prefix = ''): string => lists.map((list) => `import ${prefix}${nameOf(list)} from '../${language}/${list}.json' with { type: 'json' };\n`).join('');
const FIRST = '// Written by `node tools/build/words.ts`.\nimport type { Words } from \'@sharetable/shared\';\n';

/** What `packages/words/src` has to look like for these lists. The setup has a list of its own, because it runs without a server. The app loads one language, and none of the texts that only the server says. The page of a form loads even less. */
export function indexes(lists: readonly string[]): [path: string, text: string][] {
  const sorted = [...lists].sort();
  const of = (...packs: string[]): string[] => sorted.filter((list) => packs.includes(list.split('/')[0] ?? ''));
  const [web, server, setup] = [of('web', 'shared'), of('server', 'shared'), of('setup')];
  const forOne = (name: string, own: readonly string[]) => TRANSLATED.map((language): [string, string] => [`packages/words/src/${name}-${language}.ts`,
    `${FIRST}${imports(language, own)}\nconst words: Words = {\n${own.map((list) => `  ...${nameOf(list)},\n`).join('')}};\nexport default words;\n`]);
  return [
    ...forOne('web', web), ...forOne('form', formLists(web)),
    ...[['server', server] as const, ['setup', setup] as const].map(([name, own]): [string, string] => [`packages/words/src/${name}.ts`,
      `${FIRST}${TRANSLATED.map((language) => imports(language, own, `${language}_`)).join('')}\n${TRANSLATED.map((language) => `const ${language}: Words = {\n${own.map((list) => `  ...${language}_${nameOf(list)},\n`).join('')}};\n`).join('')}export const WORDS = { ${TRANSLATED.join(', ')} };\n`]),
  ];
}
