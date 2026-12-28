import type { ImportType, OfferedLink } from '@sharetable/shared';
import type { CsvLook, Print } from './look.ts';

/** So many of the different values have to be names of the other table, and so many of its rows have to have a name of their own. */
const [ENOUGH, UNIQUE] = [0.9, 0.9];
const FEW = 40;
const POSSIBLE: ReadonlySet<ImportType> = new Set<ImportType>(['text', 'longText', 'number', 'singleSelect', 'email', 'url']);

/** Columns whose values are the names of another table's records. For each column the table that fits best. */
export function offeredLinks(files: readonly { file: number; look: CsvLook }[]): OfferedLink[] {
  const targets = files.filter(({ look }) => look.names.length > 0 && look.names.length >= look.rows * UNIQUE);
  return files.flatMap(({ file, look }) => look.columns.flatMap(({ source, name, type }) => {
    const sample = look.samples[source]!;
    // The first column names the records, and a link can't do that.
    if (source === 0 || sample.length === 0 || !POSSIBLE.has(type)) return [];
    const fits = targets.flatMap((target): OfferedLink[] => {
      // Any column with 1, 2, 3 would fit any table that is numbered.
      if (target.file === file || (type === 'number' && !isCalledLike(name, target.look))) return [];
      const isName = ({ whole, parts }: (typeof sample)[number]): boolean => has(target.look.names, whole) || (parts.length > 0 && parts.every((part) => has(target.look.names, part)));
      // Most columns have nothing to do with most tables, and a few values show that.
      if (sample.length > FEW && sample.slice(0, FEW).filter(isName).length < FEW / 2) return [];
      const found = sample.filter(isName).length;
      return found >= sample.length * ENOUGH ? [{ file, column: source, toFile: target.file, values: sample.length, found }] : [];
    });
    return fits.sort((one, other) => other.found - one.found).slice(0, 1);
  }));
}

function has(sorted: Float64Array, print: Print): boolean {
  let [from, to] = [0, sorted.length];
  while (from < to) { const middle = (from + to) >>> 1; if (sorted[middle]! < print) from = middle + 1; else to = middle; }
  return sorted[from] === print;
}
/** "Customer ID" and "customers.csv", or both columns are called "SKU". */
function isCalledLike(column: string, { table, columns }: CsvLook): boolean {
  const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const [own, other, first] = [plain(column), plain(table).replace(/e?s$/, ''), plain(columns[0]?.name ?? '')];
  return (other.length >= 3 && own.startsWith(other)) || (own === first && !['id', 'no', 'nr', 'number', 'column1'].includes(own));
}
