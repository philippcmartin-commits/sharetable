import { BlockList, isIP } from 'node:net';
import { AppError, phrase } from '@sharetable/shared';
import type { Network, NetworkInput } from '@sharetable/shared';
import { recorded } from '../accounts/audit.ts';
import { callerId } from '../accounts/context.ts';
import type { Accounts, Caller } from '../accounts/context.ts';
import { decrypt, encrypt } from '../accounts/encryption.ts';
import { requirePermission } from '../accounts/permissions.ts';
import { storeNetwork, storedNetwork } from '../data/accounts/network.ts';
import type { StoredNetwork } from '../data/accounts/network.ts';
import type { RecordStore } from '../data/records/store.ts';
import { fingerprintOf, makeAuthority } from './certificates.ts';
import type { Authority } from './certificates.ts';

export interface NetworkContext { store: Pick<RecordStore, 'db'>; accounts: Accounts }

const PURPOSE = 'certificate authority';

export function requireNetworkRight({ accounts }: NetworkContext, caller: Caller): void { requirePermission(accounts, caller, 'settings.manage'); }

/** Stores what is wanted. Opening the door comes after the answer. `names`: how this computer is called now. */
export function setNetwork({ store: { db }, accounts }: NetworkContext, caller: Caller, input: NetworkInput, names: readonly string[]): void {
  recorded(accounts, { userId: callerId(caller), action: 'setNetwork', address: caller.address }, (note) => {
    requirePermission(accounts, caller, 'settings.manage');
    note(change(db, accounts, input, names));
  });
}
/** For someone who sits at the server, while it is stopped. */
export function setNetworkOnServer({ store: { db }, accounts }: NetworkContext, input: NetworkInput, isForInternet = false): void {
  recorded(accounts, { userId: null, action: 'setNetwork' }, (note) => { note({ onServer: true, ...change(db, accounts, input, [], isForInternet) }); });
}
/** The port that was open in the own network before the tunnel. null: there was none, or its certificate is gone. */
export function doorBeforeInternet({ store: { db } }: NetworkContext): number | null {
  const { door, authority } = storedNetwork(db);
  return door.kind === 'proxy' && authority !== null ? door.internet?.instead ?? null : null;
}
/** What the audit log says about it. */
function change(db: RecordStore['db'], accounts: Accounts, input: NetworkInput, names: readonly string[], isForInternet = false): Record<string, unknown> {
  const { door: before, authority: known } = storedNetwork(db);
  let authority = known;
  let isNew = false;
  if (input.kind === 'certificate' && (!authority || input.newAuthority)) {
    const made = makeAuthority(names, accounts.clock());
    authority = { certificate: made.certificate, keyEncrypted: encrypt(accounts.encryptionKey, PURPOSE, made.privateKey), names: [...names] };
    isNew = true;
  }
  if (input.kind === 'proxy') { if (input.from !== null) networkOf(input.from); if (input.before !== null) networksOf(input.before); }
  const instead = before.kind === 'certificate' ? before.port : before.kind === 'proxy' ? before.internet?.instead ?? null : null;
  const door: Network = input.kind === 'certificate' ? { kind: 'certificate', port: input.port } : input.kind === 'proxy' && isForInternet ? { ...input, internet: { instead } } : input;
  storeNetwork(db, { door, authority });
  return { ...door, ...(isNew && authority ? { newAuthority: fingerprintOf(authority.certificate) } : {}) };
}

/** For the server itself: with the key. */
export function networkNow({ store, accounts }: NetworkContext): { stored: StoredNetwork; authority: Authority | null } {
  const stored = storedNetwork(store.db);
  return { stored, authority: stored.authority && { certificate: stored.authority.certificate, privateKey: decrypt(accounts.encryptionKey, PURPOSE, stored.authority.keyEncrypted) } };
}

/** Who may connect. The whole internet is never "the proxy". */
export function networkOf(text: string): BlockList { const list = new BlockList(); add(list, text, 48, 'from'); return list; }
/** Programs in front of the one that connects. What they say about a visitor counts, so nobody else may be among them. The networks of large providers are wide. */
export function networksOf(text: string): BlockList { const list = new BlockList(); for (const one of text.split(' ')) add(list, one, 19, 'before'); return list; }
function add(list: BlockList, text: string, least: number, setting: 'from' | 'before'): void {
  const [address = '', digits] = text.split('/');
  const family = isIP(address);
  const most = family === 6 ? 128 : 32;
  const prefix = digits === undefined ? most : Number(digits);
  if (family === 0 || prefix > most || prefix < (family === 6 ? least : 8)) throw new AppError('invalidValue', phrase('Expected an address like 10.0.0.5 or a network like 172.18.0.0/16'), { path: [setting] });
  list.addSubnet(address, prefix, family === 6 ? 'ipv6' : 'ipv4');
}
