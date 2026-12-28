import { harmlessText, knownFile } from './harmless.ts';
import { CODES, KINDS } from './knownWords.ts';

/** An error with only what is known to be harmless. */
export interface Fault { kind: string; code: string | null; message: string; /** File, line and column, the innermost first. */ places: readonly string[] }

const MOST_PLACES = 14;
/** The end of a line of a stack, as Chrome, Firefox and Safari write it: a path, the line, the column. */
const PLACE = /(?:^|[\s(@])([^\s(@]*):(\d{1,7}):(\d{1,7})\)?$/;

/** Without the names of functions: they can be made while the program runs, and with the version the place says the same. */
function placesIn(stack: string): string[] {
  const places: string[] = [];
  for (const line of stack.split('\n')) {
    const [, path, row, column] = PLACE.exec(line.trimEnd()) ?? [];
    if (path === undefined) continue;
    const file = knownFile(path);
    const place = file === null ? '…' : `${file}:${row}:${column}`;
    if (place !== '…' || places.at(-1) !== '…') places.push(place);
    if (places.length === MOST_PLACES) break;
  }
  return places;
}
const withoutPlaces = (text: string): string => text.split('\n').filter((line) => !PLACE.test(line.trimEnd()) && !/^\s+at /.test(line)).join('\n');
const isKnownCode = (code: unknown): code is string => typeof code === 'string' && CODES.has(code);

/** `reason`: our own word for why something was refused, only ever one that stands in the code. */
export function faultOf(error: unknown, reason: string | null = null): Fault {
  if (!(error instanceof Error)) return typeof error === 'string' ? faultIn(error, reason) : { kind: 'Error', code: reason, message: '…', places: [] };
  const { code } = error as { code?: unknown };
  const kind = KINDS.has(error.name) ? error.name : 'Error';
  return {
    kind, code: reason ?? (isKnownCode(code) ? code : null), places: placesIn(error.stack ?? error.message),
    // What the server says about a request is written for the person who sent it, with the names of their things.
    message: kind === 'ApiError' ? '' : harmlessText(withoutPlaces(error.message)),
  };
}
/** The same from what a program wrote down. */
export function faultIn(text: string, reason: string | null = null): Fault {
  const kind = (text.match(/\b\w*Error\b/g) ?? []).find((one) => KINDS.has(one)) ?? 'Error';
  return { kind, code: reason ?? (text.match(/\b[A-Z_]{3,40}\b/g) ?? []).find(isKnownCode) ?? null, message: harmlessText(withoutPlaces(text)), places: placesIn(text) };
}
export const faultText = ({ kind, code, message, places }: Fault): string => [`${[kind, code].filter((one) => one !== null).join(' ')}${message === '' ? '' : `: ${message}`}`, ...places.map((place) => `  at ${place}`)].join('\n');
