import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sha256Of } from '../../packages/server/src/updates/signed.ts';
import { root } from '../files.ts';

/** The packs that were made on this computer, by their content. It keeps somebody from signing one of GitHub, which has the same name, out of the wrong folder. */
const LIST = join(root, 'dist', 'made-here.txt');

export function noteMadeHere(pack: Buffer, list = LIST): void {
  mkdirSync(join(list, '..'), { recursive: true });
  appendFileSync(list, `${sha256Of(pack)}\n`);
}
export const wasMadeHere = (pack: Buffer, list = LIST): boolean => existsSync(list) && readFileSync(list, 'utf8').split('\n').includes(sha256Of(pack));
