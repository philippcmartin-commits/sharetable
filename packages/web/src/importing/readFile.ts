import { decodeBytes, findSeparator, spoken, t, whyNoCsv } from '@sharetable/shared';
import type { Decoded, Separator } from '@sharetable/shared';

export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export function fileSizeProblem(file: Pick<File, 'size'>): string | null {
  return file.size > MAX_FILE_BYTES ? t('This file is larger than 50 MB. Choose a smaller file.') : null;
}

export async function readFileBytes(file: File): Promise<Uint8Array> {
  try {
    return new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new Error(t('The file could not be read. Choose it again.'));
  }
}

/** An Excel file, a picture or anything else that is no text. null: it can be read. */
export function contentProblem(bytes: Uint8Array, filename: string): string | null {
  const why = whyNoCsv(bytes, filename);
  return why && spoken(why);
}

export function decodeFile(bytes: Uint8Array): Decoded {
  return decodeBytes(bytes);
}

export function separatorOf(text: string): Separator {
  return findSeparator(text);
}
