import { ENGLISH, phrase, spoken } from '@sharetable/shared';
import type { Said } from '@sharetable/shared';
import { MISSING } from '../../../../../script-runner/src/index.ts';
import { asValue } from '../../../language/said.ts';

/** Texts and comments. A text that never ends goes to the end of its line, a template to the end of the script. */
const QUOTED = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:\\[\s\S]|[^'\\\n])*'?|"(?:\\[\s\S]|[^"\\\n])*"?|`(?:\\[\s\S]|[^`\\])*`?/g;
const blank = (text: string): string => text.replace(/[^\n]/g, ' ');

/** Why the functions in `MISSING` are missing. They stand there for scripts, which read English, and once more here for people. */
export const MISSING_WHYS: readonly string[] = [
  phrase('a script can\'t load modules'), phrase('fetch takes a text, URLSearchParams or bytes, and answers at once with everything'), phrase('a script can\'t change tables and fields'),
  phrase('nobody sits in front of a script. Give the step an input and read it with input.config()'), phrase('a script has no page. Use console.log(), or output.set() for later steps'),
  phrase('use console.log()'), phrase('use text(), json() or arrayBuffer()'),
];

/** Of one script. Whoever has more has to write it anew anyway. */
const MOST = 200;
/** `why`: what stands behind "Line 3 of the script". */
interface Finding { line: number; why: Said }
const CHECKS: { pattern: RegExp; inTexts: boolean; why: Said }[] = [
  { pattern: /\bapi\.airtable\.com\b/g, inTexts: true, why: phrase('asks Airtable itself over its API, not this base') },
  { pattern: /\bremoteFetchAsync\b/g, inTexts: false, why: phrase('uses remoteFetchAsync, which doesn’t exist here. fetch does the same') },
  { pattern: /^[ \t]*import\b[ \t]*[\w{*'"]|\bimport[ \t]*\(/gm, inTexts: false, why: phrase('loads a module, which a script can’t do here') },
  { pattern: /\b(?:Buffer|process|module|__dirname)\s*\./g, inTexts: false, why: phrase('uses something of Node.js that doesn’t exist here') },
  ...Object.entries(MISSING).flatMap(([owner, { names, why }]) => names.map((name) => {
    const called = ['base', 'input', 'output', 'console'].includes(owner) ? `${owner}.${name}` : name;
    return { pattern: patternOf(owner, name), inTexts: false, why: phrase('uses {name}, which isn’t available here: {why}', { name: called, why: asValue(why) }) };
  })),
];
function patternOf(owner: string, name: string): RegExp {
  if (owner === '') return new RegExp(`(?<![.\\w$])${name}\\s*\\(`, 'g');
  if (owner === 'classes') return new RegExp(`\\bnew\\s+${name}\\b`, 'g');
  // What a table or a field is called in a script, nobody knows.
  return new RegExp(['table', 'field', 'response'].includes(owner) ? `\\.\\s*${name}\\s*\\(` : `(?<![.\\w$])${owner}\\s*\\.\\s*${name}\\b`, 'g');
}

/** What in a script won't work here, as far as reading it can tell. It says the line and never the line itself. */
export function scriptProblemsIn(code: string): Finding[] {
  const withoutComments = code.replace(QUOTED, (found) => (found.startsWith('/') ? blank(found) : found));
  const onlyCode = code.replace(QUOTED, blank);
  const findings = new Map<string, Finding>();
  for (const { pattern, inTexts, why } of CHECKS) {
    const text = inTexts ? withoutComments : onlyCode;
    let [line, counted] = [1, 0];
    for (const { index } of text.matchAll(pattern)) {
      for (; counted < index; counted += 1) if (text[counted] === '\n') line += 1;
      findings.set(`${line} ${spoken(why, ENGLISH)}`, { line, why });
      if (findings.size >= MOST) return [...findings.values()];
    }
  }
  return [...findings.values()].sort((a, b) => a.line - b.line);
}
