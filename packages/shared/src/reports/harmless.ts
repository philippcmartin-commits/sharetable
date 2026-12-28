import { PARTS_OF_LANGUAGE, WORDS } from './knownWords.ts';

const LEFT_OUT = '…';
const LONGEST = 300;
/** The only two numbers that stay. The first is what a crash of Windows says, in a sentence of ours (`packages/setup/src/run.ts`), the second says which fault React means. */
const NUMBERS = [/\bended with the (code \d{1,10})\b/, /\bMinified React (error #\d{1,4});/];

/** Files of the program itself. `packages/…` when it runs from the source, `files/…` in the browser with the sum that the build puts into the name. Nothing before that is kept: it names a person, a folder or a server. */
export function knownFile(path: string): string | null {
  const plain = path.replaceAll('\\', '/');
  return /(?:^|\/)((?:manage|server|backup|log|translate)\.js)$/.exec(plain)?.[1]
    ?? /^https?:\/\/[^/]+\/(files\/[A-Za-z]{1,40}-[\w-]{8}\.js)$/.exec(plain)?.[1]
    ?? /(?:^|\/)(packages\/(?:setup|server|shared|web|script-runner|extension-kit)\/src\/(?:[A-Za-z]{1,40}\/){0,6}[A-Za-z]{1,40}\.tsx?)$/.exec(plain)?.[1]
    ?? /^(node:[a-z_]{1,30}(?:\/[a-z_]{1,30}){0,4})$/.exec(plain)?.[1] ?? null;
}

function harmlessWord(word: string): string {
  const [, before = '', core = '', after = ''] = /^([("'[{]*)(.*?)([)\]}"'.,:;!?]*)$/s.exec(word) ?? [];
  const end = after.replace(/["'\]}]/g, '');
  if (WORDS.has(core)) return `${before.includes('(') ? '(' : ''}${core}${end}`;
  const file = knownFile(core);
  if (file !== null) return `${file}${end}`;
  const part = /^[\w$().?]+\.(\w+)$/.exec(core)?.[1];
  return part !== undefined && PARTS_OF_LANGUAGE.has(part) ? `${LEFT_OUT}.${part}${end}` : `${LEFT_OUT}${end.replace(/[()]/g, '')}`;
}

/**
 * An error message without anything that came from a person. First everything goes that usually holds something of theirs: what stands in quotes, addresses, paths.
 * Then only words stay that are known to be ours or those of the engine, so a forgotten case is left out and not let through.
 */
export function harmlessText(text: string): string {
  const numbers = NUMBERS.flatMap((one) => one.exec(text)?.[1] ?? []).map((number) => ` (${number})`).join('');
  const without = text.slice(0, 5000)
    .replace(/\breading '(\w+)'/g, (_, name: string) => (PARTS_OF_LANGUAGE.has(name) ? `reading x.${name}` : `reading ${LEFT_OUT}`))
    .replace(/"[^"\n]*"?|“[^”\n]*”?|„[^“”\n]*[“”]?|«[^»\n]*»?|`[^`\n]*`?|(?<!\w)'[^'\n]*'?|(?<!\w)‘[^’\n]*’?/g, ` ${LEFT_OUT} `)
    .replace(/\S+@\S+/g, LEFT_OUT)
    // A folder may have spaces in its name, so nobody knows where a path ends.
    .replace(/(?:\b[A-Za-z]:[\\/]|\\\\|(?<![\w:/])~?\/(?=\w))[^\n]*/g, (path) => knownFile(path.trim()) ?? LEFT_OUT);
  const words = without.split(/\s+/).filter((word) => word !== '').map(harmlessWord);
  const said = words.filter((word, index) => word !== LEFT_OUT || words[index - 1] !== LEFT_OUT).join(' ');
  return `${said.length > LONGEST ? `${said.slice(0, LONGEST)}${LEFT_OUT}` : said}${numbers}`;
}
