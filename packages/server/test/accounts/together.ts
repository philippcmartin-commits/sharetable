import { randomBytes } from 'node:crypto';
import { newId } from '@sharetable/shared';
import { accountData, passwordHasher, resolveSession, signIn } from '../../src/accounts/index.ts';
import type { Accounts, NewSession } from '../../src/accounts/index.ts';
import { createAccessChanges } from '../../src/access/changes/index.ts';
import { keepingHolders } from '../../src/access/holders.ts';
import { powersOf } from '../../src/access/powers.ts';
import { createWorld } from '../access/world.ts';
import { CHEAP, HOME, PASSWORD, person } from './world.ts';

/** Accounts with the real access service on one database. For everything where the two only do harm together. */
export function together() {
  const world = createWorld();
  let now = Date.parse('2026-12-25T10:00:00.000Z');
  const accounts: Accounts = {
    data: accountData(world.db), access: world.service, changes: createAccessChanges({ store: world.store, now: () => new Date(now) }), keepHolders: (change) => keepingHolders(world.store, change), powers: (userId) => powersOf(world.store, userId),
    passwords: passwordHasher(CHEAP), encryptionKey: randomBytes(32), clock: () => new Date(now),
  };
  const add = async (name: string) => {
    const [id, email] = [newId('user'), `${name}@example.com`];
    accounts.data.users.add({ id, email, name, passwordHash: await accounts.passwords.hash(PASSWORD), createdAt: accounts.clock().toISOString() });
    return person(email, await signIn(accounts, { email, password: PASSWORD, address: HOME }));
  };
  return {
    world, accounts, add, wait: (ms: number) => { now += ms; },
    isOpen: (session: NewSession) => resolveSession(accounts, session.secret) !== null,
    audit: (action: string) => accounts.data.audit.read({ action }, 100),
  };
}
