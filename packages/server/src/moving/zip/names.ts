import { phrase } from '@sharetable/shared';
import { asValue } from '../../language/said.ts';
import { BrokenZip } from './format.ts';

/** Windows keeps these for itself, whatever stands behind a dot. */
const KEPT = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$|clock\$)(\.|$)/i;
const LONGEST = 1000;

/** Without the flag for UTF-8 nobody knows. The names that count for us have only plain letters. */
export function nameFrom(bytes: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

/** The path inside of the ZIP with "/" between its parts, and one more at the end of a folder. Whatever could lead out of a folder or onto something else is refused. */
export function plainPath(name: string): string {
  const refuse = (why: string): never => { throw new BrokenZip(phrase('The ZIP file has an entry with a name that is not allowed: {name} {why}', { name: JSON.stringify(name.slice(0, 100)), why: asValue(why) })); };
  if (name === '' || name.length > LONGEST) return refuse(phrase('is empty or too long'));
  if (/[\p{Cc}\ufffe\uffff]/u.test(name)) return refuse(phrase('has invisible characters'));
  // Older programs on Windows write "\".
  const path = name.replaceAll('\\', '/');
  if (path.startsWith('/')) return refuse(phrase('begins at the root of a disk'));
  if (path.includes(':')) return refuse(phrase('has a colon'));
  const isFolder = path.endsWith('/');
  const parts = (isFolder ? path.slice(0, -1) : path).split('/').filter((part) => part !== '.');
  for (const part of parts) {
    if (part === '..') return refuse(phrase('leads out of its folder'));
    if (part === '') return refuse(phrase('has an empty part'));
    if (/[. ]$/.test(part)) return refuse(phrase('has a part that ends with a dot or a space'));
    if (KEPT.test(part)) return refuse(phrase('is a name that Windows keeps for itself'));
  }
  return parts.join('/') + (isFolder ? '/' : '');
}
/** Two names are the same if a disk could take them for one. */
export const keyOf = (path: string): string => path.replace(/\/$/, '').normalize('NFC').toLowerCase();
