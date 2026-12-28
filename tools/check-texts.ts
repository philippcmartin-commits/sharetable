import type { Words } from '../packages/shared/src/index.ts';
import { projectFiles, readProject, report } from './files.ts';
import { NOT_YET } from './texts/englishOnly.ts';
import { placesIn } from './texts/find.ts';
import { helpProblems } from './texts/help.ts';
import { indexes } from './texts/indexes.ts';
import { TRANSLATED, listPath, readList, usedTexts } from './texts/lists.ts';
import type { Used } from './texts/lists.ts';

/*
 * Every text that people read is there in every language: it goes through `t`, its translations stand in `packages/words`, and nothing is left over there.
 * The same goes for the topics of the help, which are files of their own.
 * After changing a text: `node tools/build/words.ts` puts the lists in order and says what is missing.
 */
const { lists, problems } = usedTexts();
const MOST_SHOWN = 60;

const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((one, index) => one === b[index]);
/** The forms that a language has besides "other". A million in French has one of its own, which nobody misses. */
const formsOf = (language: string): string[] => new Intl.PluralRules(language).resolvedOptions().pluralCategories.filter((form) => form !== 'many');

function checkOne(path: string, language: string, { text, one }: Used, translation: Words[string] | undefined): void {
  // `MEANING` in `packages/shared/src/language/speech.ts` takes only such a hint away. Any other would stand on the screen in English.
  if (/\S\|\S/.test(text) && !/^[^|]+\|[a-z ]+$/.test(text)) problems.push(`${path}: “${text}” needs a hint of small letters after the “|”`);
  const forms = typeof translation === 'string' ? { other: translation } : translation ?? {};
  if ((one !== null) === (typeof translation === 'string')) problems.push(`${path}: “${text}” ${one === null ? 'is one text, not one for each number' : `needs a text for each of ${formsOf(language).join(', ')}`}`);
  if (one !== null) for (const form of formsOf(language)) if (!(form in forms)) problems.push(`${path}: “${text}” has no text for “${form}”`);
  for (const [form, said] of Object.entries(forms)) {
    if (said.trim() === '') { problems.push(`${path}: “${text}” is empty`); continue; }
    const wanted = placesIn(text);
    // "One record" may leave its number out.
    const has = placesIn(said);
    if (!same(has, wanted) && !(form === 'one' && same(has, wanted.filter((place) => place !== 'count')))) problems.push(`${path}: “${said}” has other places for values than “${text}”`);
  }
}

let count = 0;
for (const language of TRANSLATED) {
  const seen = new Map<string, { path: string; said: string }>();
  for (const [list, used] of lists) {
    const path = listPath(language, list);
    const words = readList(language, list);
    const wanted = new Map(used.map((one) => [one.text, one]));
    for (const one of wanted.values()) {
      if (!Object.hasOwn(words, one.text)) { problems.push(`${path}: “${one.text}” is missing (${one.path}:${one.line})`); continue; }
      count += 1;
      checkOne(path, language, one, words[one.text]);
      const said = JSON.stringify(words[one.text]);
      const before = seen.get(one.text);
      if (before && before.said !== said) problems.push(`${path}: “${one.text}” is another text in ${before.path}. The app can't tell them apart: write “${one.text}|what it means here” in the code, or take the same`);
      seen.set(one.text, { path, said });
    }
    for (const text of Object.keys(words)) if (!wanted.has(text)) problems.push(`${path}: “${text}” is used nowhere any more`);
  }
}
for (const path of projectFiles()) {
  const [, list] = /^packages\/words\/(?:de|fr)\/(.+)\.json$/.exec(path) ?? [];
  if (list && !lists.has(list)) problems.push(`${path} belongs to no folder with texts`);
}
for (const [path, text] of indexes([...lists.keys()])) if (!projectFiles().includes(path) || readProject(path) !== text) problems.push(`${path} doesn't fit the lists: node tools/build/words.ts`);

problems.push(...helpProblems());

if (problems.length > MOST_SHOWN) problems.splice(MOST_SHOWN, Infinity, `and ${problems.length - MOST_SHOWN} more`);
report('texts', problems, `${count} translations${NOT_YET.length > 0 ? `, ${NOT_YET.length} folders still only in English` : ''}`);
