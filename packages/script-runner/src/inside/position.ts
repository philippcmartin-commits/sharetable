import type { SCRIPT_CUT, ScriptError } from '../../../shared/src/index.ts';

/** How the code of the step is called in the lines of an error's `stack`. */
export const SCRIPT_FILE = 'script';
/** Our few lines in the world of the script. */
export const OUR_FILE = 'ours';
/** A stack without the lines that say nothing to the author of a script. Those of our modules (`ours/…`) are only there with newer versions of Node. */
export const ownFrames = (stack: string): string => stack.split('\n').filter((line) => !/^ {4}at .*\bours(\/[\w.]+)?:\d+:\d+\)?$/.test(line)).join('\n');
const FRAME = /(?:^|[\s(])script:(\d+):(\d+)\)?$/m;
const MOST_MESSAGE = 5_000;
/** The script can write a stack of its own, as long as its memory. */
const MOST_FRAMES = 20_000;
const CUT: typeof SCRIPT_CUT = '…\u2060';
/** Every text that gets shorter here has to go through this. Otherwise the server doesn't know that half a secret can stand at its end. */
export const cut = (text: string, most: number): string => (text.length > most ? `${text.slice(0, most)}${CUT}` : text);

/** What goes to the server. The first line of the stack that lies in the step's code is where it happened, or where it called us. */
export function problemOf(name: string, message: string, stack: string): ScriptError {
  // The message can have line breaks and look like a frame, so only what comes after it counts.
  const frames = stack.indexOf('\n    at ');
  const place = frames < 0 ? null : FRAME.exec(stack.slice(frames, frames + MOST_FRAMES));
  return { name: cut(name, 100), message: cut(message, MOST_MESSAGE), line: place ? Number(place[1]) : null, column: place ? Number(place[2]) : null };
}
/** An error in the grammar has its place at the end of the message instead. */
export function syntaxProblem(message: string): ScriptError {
  const place = /^([\s\S]*) \[script:(\d+):(\d+)\]$/.exec(message);
  const text = place?.[1] ?? message;
  const known = /function literal/.test(text) ? 'A bracket is closed here that was never opened'
    : /import statement|import\.meta|'import'|Unexpected token 'export'/.test(text) ? 'Modules are not there: a script has no import and no export' : text;
  return { name: 'SyntaxError', message: cut(known, MOST_MESSAGE), line: place ? Number(place[2]) : null, column: place ? Number(place[3]) : null };
}
