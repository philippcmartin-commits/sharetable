import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { projectFiles, root } from '../files.ts';
import { helpSeen } from '../texts/help.ts';
import { indexes } from '../texts/indexes.ts';
import { TRANSLATED, listPath, readList, usedTexts } from '../texts/lists.ts';

/**
 * Puts the word lists in the order of the code, takes out what is used nowhere any more, and prints what has no translation yet, ready to be filled in.
 * `node tools/build/words.ts [web/account …]`: only prints what is missing in these lists.
 * `node tools/build/words.ts --help-seen <topic> […]`: somebody looked, and the translations of these topics of the help fit the English text as it is now.
 */
const only = process.argv.slice(2);
if (only[0] === '--help-seen') {
  console.log(only.slice(1).flatMap(helpSeen).join('\n') || 'Say which topic: node tools/build/words.ts --help-seen editing');
  process.exit();
}
const { lists } = usedTexts();
const write = (path: string, text: string): void => { mkdirSync(dirname(root + path), { recursive: true }); writeFileSync(root + path, text); };

for (const language of TRANSLATED) {
  for (const [list, used] of lists) {
    const words = readList(language, list);
    const texts = [...new Map(used.map((one) => [one.text, one])).values()];
    write(listPath(language, list), `${JSON.stringify(Object.fromEntries(texts.flatMap(({ text }) => (Object.hasOwn(words, text) ? [[text, words[text]]] : []))), null, 2)}\n`);
    const missing = texts.filter(({ text }) => !Object.hasOwn(words, text));
    if (missing.length === 0 || (only.length > 0 && !only.includes(list))) continue;
    console.log(`${listPath(language, list)}: ${missing.length} missing\n${missing.map(({ text, one }) => `  ${JSON.stringify(text)}: ${one === null ? '""' : `{ "one": "", "other": "" }`},`).join('\n')}`);
  }
}
for (const path of projectFiles()) {
  const [, list] = /^packages\/words\/(?:de|fr)\/(.+)\.json$/.exec(path) ?? [];
  if (list && !lists.has(list)) rmSync(root + path);
}
for (const [path, text] of indexes([...lists.keys()])) write(path, text);
