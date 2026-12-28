/** How many bytes `detectType` wants to see. */
export const SNIFF_BYTES = 512;
const text = (bytes: Uint8Array, from: number, to: number): string => String.fromCharCode(...bytes.subarray(from, to));

/** Beginnings of files that are safe to name by their content. */
const STARTS: readonly (readonly [string, string])[] = [
  ['\x89PNG\r\n\x1a\n', 'image/png'], ['\xff\xd8\xff', 'image/jpeg'], ['GIF87a', 'image/gif'], ['GIF89a', 'image/gif'], ['%PDF-', 'application/pdf'],
  ['PK\x03\x04', 'application/zip'], ['\x1f\x8b', 'application/gzip'], ['7z\xbc\xaf\x27\x1c', 'application/x-7z-compressed'], ['OggS', 'audio/ogg'], ['ID3', 'audio/mpeg'], ['fLaC', 'audio/flac'],
  ['\x1a\x45\xdf\xa3', 'video/webm'], ['\xd0\xcf\x11\xe0', 'application/x-ole-storage'],
];
/** Types that a ZIP or the old Office container may be, by the ending of the name. */
const INSIDE_CONTAINER: Record<string, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', doc: 'application/msword', xls: 'application/vnd.ms-excel', ppt: 'application/vnd.ms-powerpoint',
};
/** Plain text formats, only by the ending of the name and only if the content is text. */
const TEXTS: Record<string, string> = { csv: 'text/csv', json: 'application/json', md: 'text/markdown', txt: 'text/plain' };

/**
 * The type decided by content. What the browser claims is not used. HTML and SVG are recognised so that they are named honestly;
 * the answer header offers them as a download only.
 */
export function detectType(start: Uint8Array, filename: string): string {
  const ending = /\.([A-Za-z0-9]{1,10})$/.exec(filename)?.[1]?.toLowerCase() ?? '';
  const head = text(start, 0, 16);
  if (head.startsWith('RIFF')) return text(start, 8, 12) === 'WEBP' ? 'image/webp' : text(start, 8, 12) === 'WAVE' ? 'audio/wav' : 'application/octet-stream';
  if (text(start, 4, 8) === 'ftyp') return /^avi[fs]/.test(text(start, 8, 12)) ? 'image/avif' : /^hei[cx]/.test(text(start, 8, 12)) ? 'image/heic' : 'video/mp4';
  const known = STARTS.find(([begin]) => head.startsWith(begin))?.[1];
  if (known === 'application/zip' || known === 'application/x-ole-storage') return INSIDE_CONTAINER[ending] ?? known;
  if (known) return known;
  if (start.some((byte) => byte === 0)) return 'application/octet-stream';
  const beginning = new TextDecoder().decode(start.subarray(0, SNIFF_BYTES)).toLowerCase();
  if (/<svg[\s>]/.test(beginning)) return 'image/svg+xml';
  if (/<(!doctype html|html|head|body|script|iframe|meta|a|b|p|div|img|title|style|table|h1|br)[\s>/]/.test(beginning) || /\.x?html?$/i.test(filename)) return 'text/html';
  return TEXTS[ending] ?? (start.length > 0 ? 'text/plain' : 'application/octet-stream');
}

/** Only the name, without a path, control characters or signs that turn the reading direction round ("exe.pdf" for "fdp.exe"). */
export function cleanFilename(name: string): string {
  const last = name.toWellFormed().split(/[\\/]/).at(-1) ?? '';
  const clean = last.replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  const short = clean.length > 200 ? `${clean.slice(0, 180)}${/\.[A-Za-z0-9]{1,10}$/.exec(clean)?.[0] ?? ''}` : clean;
  return short === '' || short === '.' || short === '..' ? 'file' : short;
}
