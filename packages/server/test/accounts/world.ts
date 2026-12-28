import { randomBytes } from 'node:crypto';
import { newId } from '@sharetable/shared';
import type { AccessService, Actor, Id, Permission, RightsChange, Scope } from '@sharetable/shared';
import { accountData, passwordHasher, prepareSetup, resolveSession, setup, signIn } from '../../src/accounts/index.ts';
import type { UserActor } from '../../src/accounts/context.ts';
import type { Accounts, Caller, NewSession, Own } from '../../src/accounts/index.ts';
import type { SignIn } from '../../src/accounts/signIn.ts';
import { createAccessChanges } from '../../src/access/changes/index.ts';
import { keepingHolders } from '../../src/access/holders.ts';
import { powersOf } from '../../src/access/powers.ts';
import { createAccessStore } from '../../src/data/access/store.ts';
import { openDatabase } from '../../src/db/open.ts';
import type { Database } from '../../src/db/open.ts';

/** Fast enough for hundreds of tries. One test uses the real cost. */
export const CHEAP = { memoryKib: 8, passes: 1, parallelism: 1 };
export const PASSWORD = 'quiet-Lantern-orbit-58';
export const OTHER_PASSWORD = 'violet-Gravel-tuba-31';
export const HOME = '192.168.1.20';
export const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

export interface World {
  db: Database; accounts: Accounts;
  /** Moves the clock. */ wait(ms: number): void;
  /** Rights inside a base, as `allow(userId, 'token.create', baseId)`. */ allow(userId: Id<'user'>, permission: Permission, scopeId: string): void;
  forbid(userId: Id<'user'>, permission: Permission, scopeId: string): void;
  /** What `exceeds` was asked. */ asked: { actor: Actor; change: RightsChange }[];
  /** Set it to refuse changes. */ rule: { exceeds: (change: RightsChange, actor: Actor) => boolean };
}

/** Installation permissions are read from the database, everything else is what the test allows. */
export function world(file = ':memory:', start = '2026-12-25T10:00:00.000Z', encryptionKey = randomBytes(32)): World {
  const db = openDatabase(file);
  const store = createAccessStore(db);
  let now = Date.parse(start);
  const allowed = new Set<string>();
  const asked: World['asked'] = [];
  const rule: World['rule'] = { exceeds: () => false };
  const decide = (actor: Actor, permission: Permission, scope: Scope | null): boolean => {
    if (actor.kind !== 'user') return false;
    if (scope) return allowed.has(`${actor.userId}:${permission}:${scope.id}`);
    return db.prepare("SELECT 1 FROM separate_grants WHERE scope_level = 'installation' AND principal_id = ? AND permission = ?").get(actor.userId, permission) !== undefined;
  };
  const access: AccessService = {
    can: (actor, permission, scope) => ({ allowed: decide(actor, permission, scope), reasons: [] }),
    canGrant: (actor, scope) => decide(actor, 'access.manage', scope),
    canInTrash: () => { throw new Error('not used'); },
    exceeds: (actor, asking) => {
      const changes = 'kind' in asking ? [asking] : asking;
      asked.push(...changes.map((change) => ({ actor, change })));
      return changes.some((change) => rule.exceeds(change, actor)) ? [{ userId: newId('user'), scope: null, what: 'rule' }] : [];
    },
    table: () => { throw new Error('not used'); },
    explain: () => { throw new Error('not used'); },
  };
  return {
    db, asked, rule, wait: (ms) => { now += ms; },
    allow: (userId, permission, scopeId) => { allowed.add(`${userId}:${permission}:${scopeId}`); },
    forbid: (userId, permission, scopeId) => { allowed.delete(`${userId}:${permission}:${scopeId}`); },
    accounts: { data: accountData(db), access, changes: createAccessChanges({ store, now: () => new Date(now) }), keepHolders: (change) => keepingHolders(store, change), powers: (userId) => powersOf(store, userId), passwords: passwordHasher(CHEAP), encryptionKey, clock: () => new Date(now) },
  };
}

export interface Person { id: Id<'user'>; email: string; session: NewSession; actor: UserActor; caller: Caller; own: Own }
export function person(email: string, session: NewSession): Person {
  const actor: UserActor = { kind: 'user', userId: session.userId, sessionId: session.sessionId };
  return { id: session.userId, email, session, actor, caller: { actor, address: HOME }, own: { userId: session.userId, sessionId: session.sessionId, address: HOME } };
}
export async function withAdmin(w: World = world()): Promise<World & { admin: Person }> {
  const code = prepareSetup(w.accounts) ?? '';
  const session = await setup(w.accounts, { code, email: 'ada@example.com', name: 'Ada Admin', password: PASSWORD, address: HOME });
  return { ...w, admin: person('ada@example.com', session) };
}
/** Someone with an account and an open session. The password is `PASSWORD`. */
export async function add(w: World, name: string): Promise<Person> {
  const email = `${name.toLowerCase()}@example.com`;
  w.accounts.data.users.add({ id: newId('user'), email, name, passwordHash: await w.accounts.passwords.hash(PASSWORD), createdAt: w.accounts.clock().toISOString() });
  return person(email, await signIn(w.accounts, tryAs(email)));
}
export const tryAs = (email: string, more: Partial<SignIn> = {}): SignIn => ({ email, password: PASSWORD, address: HOME, ...more });
export const isOpen = (w: World, someone: { session: NewSession }): boolean => resolveSession(w.accounts, someone.session.secret) !== null;

/** The error code, or "none". */
export async function codeOf(work: () => unknown): Promise<string> {
  try { await work(); return 'none'; } catch (error) { return (error as { code?: string }).code ?? String(error); }
}
export function addBase(w: World, name = 'Base'): Id<'base'> {
  const [workspace, base] = [addWorkspace(w), newId('base')];
  w.db.prepare("INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES (?, ?, ?, 'UTC', 1, 't')").run(base, workspace, name);
  return base;
}
export function addWorkspace(w: World): Id<'workspace'> {
  const id = newId('workspace');
  w.db.prepare("INSERT INTO workspaces (id, name, position, created_at) VALUES (?, 'W', 1, 't')").run(id);
  return id;
}
export function grantRole(w: World, principal: Id<'user'> | Id<'group'>, workspace: Id<'workspace'>, role: string): void {
  w.db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, ?, ?, 'workspace', ?, ?, 't')")
    .run(newId('grant'), principal.startsWith('usr') ? 'user' : 'group', principal, workspace, role);
}
export function grantInstallation(w: World, userId: Id<'user'>, permission: 'users.manage' | 'settings.manage'): void {
  w.accounts.data.holders.grantInstallation(userId, permission, 't');
}
export const auditOf = (w: World, action: string) => w.accounts.data.audit.read({ action }, 100);
/** From base32, as an authenticator app reads the secret. */
export function fromBase32(text: string): Buffer {
  const bits = [...text].map((char) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char).toString(2).padStart(5, '0')).join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
}
