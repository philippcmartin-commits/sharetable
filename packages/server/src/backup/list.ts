import { createHash } from 'node:crypto';
import { backupListSchema } from '@toastable/shared';
import type { BackupList } from '@toastable/shared';
import { box, fileKeyIn, newFileKey, unbox } from './box.ts';
import { DATABASE, LIST } from './names.ts';
import { readPieces } from './pieces.ts';

export class DamagedList extends Error { constructor() { super('The list of this copy is damaged'); } }
/** The checksum of a list that is not encrypted stands in its first line. */
const HEAD = /^(?:Toastable|ShareTable) backup list 1 ([a-f0-9]{64})\n/;
export const purposeOf = (what: typeof LIST | typeof DATABASE | 'file', name: string): string => `${what}:${name}`;

export function listPieces(value: BackupList, setKey: Buffer | null): Iterable<Buffer> {
  const text = Buffer.from(JSON.stringify(backupListSchema.parse(value)));
  if (setKey) return box([text], { setKey, purpose: purposeOf(LIST, value.copy) }, newFileKey());
  return [Buffer.from(`Toastable backup list 1 ${createHash('sha256').update(text).digest('hex')}\n`), text];
}
/** `copy` and `installation`: where it was found. A list from elsewhere is no list for this place. Throws `DamagedList`, or what the disk says. */
export function readList(path: string, { copy, installation, setKey }: { copy: string; installation: string; setKey: Buffer | null }): BackupList {
  const stored = [...readPieces(path)];
  let text: string;
  try {
    if (setKey) text = Buffer.concat([...unbox(stored, fileKeyIn(path, { setKey, purpose: purposeOf(LIST, copy) }))]).toString('utf8');
    else {
      const all = Buffer.concat(stored);
      const [head, wanted] = HEAD.exec(all.subarray(0, 100).toString('latin1')) ?? [];
      const content = all.subarray(head?.length ?? 0);
      if (wanted === undefined || createHash('sha256').update(content).digest('hex') !== wanted) throw new DamagedList();
      text = content.toString('utf8');
    }
    const found = backupListSchema.parse(JSON.parse(text));
    if (found.copy !== copy || found.installation !== installation || (setKey === null) !== (found.keyFile === null)) throw new DamagedList();
    return found;
  } catch { throw new DamagedList(); }
}
