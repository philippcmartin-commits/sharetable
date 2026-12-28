import { createHash } from 'node:crypto';
import { ID_PREFIXES, isId } from '@sharetable/shared';
import type { Id, IdKind } from '@sharetable/shared';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** IDs there have the form of ours, so most stay. One that hasn't gets another, always the same one, so that whatever names it still finds it. Unpacking gives everything new ones anyway. */
export function idFor<K extends IdKind>(kind: K, there: string): Id<K> {
  if (isId(kind, there)) return there;
  const hash = createHash('sha256').update(`${kind} ${there}`).digest();
  return `${ID_PREFIXES[kind]}${[...hash.subarray(0, 14)].map((byte) => ALPHABET[byte % 62]).join('')}` as Id<K>;
}
