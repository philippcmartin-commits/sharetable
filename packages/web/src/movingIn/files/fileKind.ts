import { LOOKED_AT_BYTES, spoken, t, whyNoCsv, ZIP_FILE } from '@sharetable/shared';

/** What a ZIP file begins with, an empty one too. The server looks at the same. */
const isZip = ([a, b, c, d]: Uint8Array): boolean => a === 0x50 && b === 0x4b && ((c === 3 && d === 4) || (c === 5 && d === 6));

/** Looks at the first bytes, so that nobody sends a large file that belongs somewhere else. null: it fits. */
export async function kindProblem(file: Pick<File, 'slice' | 'size' | 'name'>, wanted: 'csv' | 'zip'): Promise<string | null> {
  let begins: Uint8Array;
  try { begins = new Uint8Array(await file.slice(0, LOOKED_AT_BYTES).arrayBuffer()); } catch { return t('This file can’t be read any more. Choose it again.'); }
  if (file.size === 0) return t('This file is empty.');
  if (wanted === 'zip') return isZip(begins) ? null : t('This is not a ZIP file. For CSV files go back and choose “CSV files”.');
  const why = whyNoCsv(begins, file.name);
  return why && `${spoken(why)}${why === ZIP_FILE ? ` ${t('For a ZIP file of ShareTable go back and choose that.')}` : ''}`;
}
