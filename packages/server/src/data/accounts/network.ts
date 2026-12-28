import type { Network } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

export interface StoredNetwork {
  door: Network;
  /** Stays when the door is closed, so devices that installed its certificate still know it when it opens again. */ authority: { certificate: string; keyEncrypted: string; names: string[] } | null;
}

export function storedNetwork(db: Database): StoredNetwork {
  const row = prepared(db, 'SELECT * FROM network WHERE id = 1').get();
  if (!row) return { door: { kind: 'off' }, authority: null };
  const door = JSON.parse(String(row['door'])) as Network;
  return {
    // One that was stored by 0.1.0 has no "before".
    door: door.kind === 'proxy' ? { ...door, before: door.before ?? null } : door,
    authority: row['authority'] === null ? null : { certificate: String(row['authority']), keyEncrypted: String(row['authority_key_encrypted']), names: JSON.parse(String(row['names'])) as string[] },
  };
}
/** Call it inside a transaction. */
export function storeNetwork(db: Database, { door, authority }: StoredNetwork): void {
  prepared(db, 'INSERT OR REPLACE INTO network (id, door, authority, authority_key_encrypted, names) VALUES (1, ?, ?, ?, ?)')
    .run(JSON.stringify(door), authority?.certificate ?? null, authority?.keyEncrypted ?? null, authority ? JSON.stringify(authority.names) : null);
}
