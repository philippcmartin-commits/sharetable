import { locale, t } from '@sharetable/shared';
import type { ReadAttachment } from '@sharetable/shared';

/** The only types that the server sends as a picture. */
const PICTURES: ReadonlySet<string> = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);
const TEXTS: ReadonlySet<string> = new Set(['text/plain', 'text/csv', 'text/markdown', 'application/json']);
/** Longer texts would only slow the browser down. They can be downloaded. */
const LONGEST_TEXT = 1_000_000;
const LARGEST_PDF = 100_000_000;

type Shown = 'picture' | 'pdf' | 'text' | null;
/** How the app can show a file. null: only as a download. Never HTML or SVG, both can run scripts. */
export function shownAs({ type, size }: Pick<ReadAttachment, 'type' | 'size'>): Shown {
  if (PICTURES.has(type)) return 'picture';
  if (type === 'application/pdf') return size <= LARGEST_PDF ? 'pdf' : null;
  return TEXTS.has(type) && size <= LONGEST_TEXT ? 'text' : null;
}
const UNITS = ['kilobyte', 'megabyte', 'gigabyte'] as const;
/** "1.5 MB", and "1,5 Mo" in French. */
export function sizeText(bytes: number): string {
  if (bytes < 1000) return t('{size} B', { size: bytes });
  const at = bytes < 1e6 ? 0 : bytes < 1e9 ? 1 : 2;
  const size = bytes / 1000 ** (at + 1);
  return new Intl.NumberFormat(locale(), { style: 'unit', unit: UNITS[at], maximumFractionDigits: size >= 10 ? 0 : 1 }).format(size);
}
/** "PDF", "DOCX". What the name says, for a tile without a picture. */
export const endingOf = (filename: string): string => /\.([A-Za-z0-9]{1,5})$/.exec(filename)?.[1]?.toUpperCase() ?? '';
