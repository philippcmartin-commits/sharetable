import { parseCsv } from './parse.ts';

export const SEPARATORS = [',', ';', '\t', '|'] as const;
export type Separator = (typeof SEPARATORS)[number];

const SAMPLE_CHARS = 64_000;
const SAMPLE_ROWS = 20;

/** A first line like "sep=;", as Excel writes it. The parser leaves it out. */
const TOLD = /^\s*"?sep=([,;\t|])"?[^\S\t]*(?:[\r\n]|$)/i;

/** Takes the separator that the first line names, or picks the one that gives the first rows the same number of columns most often. */
export function findSeparator(text: string): Separator {
  const told = SEPARATORS.find((one) => one === TOLD.exec(text)?.[1]);
  if (told) return told;
  const sample = text.slice(0, SAMPLE_CHARS);
  let best: { separator: Separator; matching: number; width: number } | null = null;
  for (const separator of SEPARATORS) {
    const rows = parseCsv(sample, separator).slice(0, SAMPLE_ROWS);
    const counts = new Map<number, number>();
    for (const row of rows) counts.set(row.length, (counts.get(row.length) ?? 0) + 1);
    let width = 1;
    let matching = 0;
    for (const [count, seen] of counts) {
      if (count < 2) continue;
      if (seen > matching || (seen === matching && count > width)) {
        matching = seen;
        width = count;
      }
    }
    if (matching === 0) continue;
    if (!best || matching > best.matching || (matching === best.matching && width > best.width)) {
      best = { separator, matching, width };
    }
  }
  return best?.separator ?? ',';
}
