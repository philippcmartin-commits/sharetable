import { isIP } from 'node:net';
import { AppError, phrase } from '@sharetable/shared';
import type { AllowedAddresses, Id, Said } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/** Addresses that are refused otherwise (this computer, the local network), and that scripts of one base may reach all the same (decision 016). */
export type AllowedAddress = AllowedAddresses['addresses'][number];

export const allowedAddresses = (db: Database, baseId: Id<'base'>): AllowedAddress[] =>
  prepared(db, 'SELECT host, port FROM fetch_allow_list WHERE base_id = ? ORDER BY host, port').all(baseId).map((row) => ({ host: String(row['host']), port: Number(row['port']) }));

/** Replaces the whole list. `changed` is told inside the transaction what was there, for the audit log. */
export function setAllowed(db: Database, baseId: Id<'base'>, wanted: readonly AllowedAddress[], changed: (before: AllowedAddress[], after: AllowedAddress[]) => void): void {
  const hosts = wanted.map(({ host, port }, index) => ({ host: plainHost(host, index), port }));
  inTransaction(db, () => {
    const before = allowedAddresses(db, baseId);
    prepared(db, 'DELETE FROM fetch_allow_list WHERE base_id = ?').run(baseId);
    for (const { host, port } of hosts) prepared(db, 'INSERT OR IGNORE INTO fetch_allow_list (base_id, host, port) VALUES (?, ?, ?)').run(baseId, host, port);
    changed(before, allowedAddresses(db, baseId));
  });
}

const LABEL = /^(?!-)[a-z0-9_-]{1,63}(?<!-)$/;
/**
 * One way to write each host: small letters, umlauts as "xn--", IPv6 short and without brackets. What means something else than it looks like is refused:
 * 127.1 and 0x7f.0.0.1 are both 127.0.0.1.
 */
export function plainHost(text: string, index: number): string {
  const refuse = (message: Said): never => { throw new AppError('invalidValue', message, { path: ['addresses', index, 'host'] }); };
  const bare = text.replace(/^\[(.*)\]$/, '$1');
  if (isIP(bare) === 6) return URL.parse(`http://[${bare}]`)?.hostname.slice(1, -1) ?? refuse(phrase('An IPv6 address is written without “%” and a network card'));
  if (bare.includes('*')) return refuse(phrase('Name each host by itself. A “*” for several is not possible'));
  // Only these can be in a host; "/", "@", ":" and the like would make the rest something else.
  if (!/^[\p{L}\p{N}\p{M}._-]+$/u.test(bare)) return refuse(phrase('Write only the name or address of the host, without “http://”, port or path'));
  const host = URL.parse(`http://${bare}`)?.hostname.replace(/\.$/, '');
  if (!host || host.length > 253) return refuse(phrase('This is not the name or address of a host'));
  if (isIP(host) === 4) return host === bare.replace(/\.$/, '') ? host : refuse(phrase('Write the address as four numbers with dots'));
  return host.split('.').every((label) => LABEL.test(label)) ? host : refuse(phrase('This is not the name or address of a host'));
}
