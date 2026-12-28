/**
 * The pieces that a pattern for dates can have there, in the order in which they are looked for. Ours has fewer, and would write what it doesn't know
 * into the text letter by letter, so a pattern is looked through before it is taken over.
 */
const PIECE = /\[[^[]*?\]|LTS|LT|L{1,4}|l{1,4}|Mo|M{1,4}|DDDo|Do|D{1,4}|do|d{1,4}|wo|ww?|Wo|WW?|Qo|Q|N{1,5}|Y{5,6}|YYYY|YY|Y|y{1,4}|G{2,5}|g{2,5}|e|E|a|A|hh?|HH?|kk?|mm?|ss?|S+|x|X|zz?|ZZ?/g;
const WRITTEN = new Set([
  'YYYY', 'YY', 'MMMM', 'MMM', 'MM', 'M', 'DDDD', 'DDD', 'DD', 'D', 'Do', 'dddd', 'ddd', 'd', 'E', 'Q', 'WW', 'W', 'ww', 'w', 'HH', 'H', 'hh', 'h', 'kk', 'k', 'mm', 'm', 'ss', 's', 'SSS', 'SS', 'S', // no text
  'A', 'a', 'Z', 'ZZ', 'X', 'x', 'L', 'LL', 'LLL', 'LLLL', 'LT', 'LTS',
]);
const READ = new Set(['YYYY', 'YY', 'MMMM', 'MMM', 'MM', 'M', 'DD', 'D', 'dddd', 'ddd', 'HH', 'H', 'hh', 'h', 'kk', 'k', 'mm', 'm', 'ss', 's', 'SSS', 'SS', 'S', 'A', 'a', 'Z', 'ZZ']);

/** The first piece that ours doesn't know, or null. */
export function unknownPiece(pattern: string, use: 'write' | 'read'): string | null {
  const known = use === 'write' ? WRITTEN : READ;
  return pattern.match(PIECE)?.find((piece) => !piece.startsWith('[') && !known.has(piece)) ?? null;
}
