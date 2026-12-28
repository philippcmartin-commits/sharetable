import { AppError } from '@sharetable/shared';
import type { Actor, Id, Permission, RightsChange, Scope } from '@sharetable/shared';
import type { Principal } from '../../data/access/rows.ts';
import type { AccessStore } from '../../data/access/store.ts';
import type { Opening } from '../../data/opening.ts';
import { sameScope } from '../change.ts';
import { decide, grantRightsIn, rightsAt } from '../decide.ts';
import { createMeasure } from '../exceeds.ts';
import { createReader } from '../reader.ts';
import type { Reader } from '../reader.ts';
import { whoIs } from '../who.ts';
import type { Who } from '../who.ts';

/** The workspace or base named in the path of the route. */
export type PathScope = Extract<Scope, { level: 'workspace' | 'base' }>;
export interface ChangeParts {
  store: AccessStore; now: () => Date; opening: Opening;
  /** Around a change of a rule, inside its transaction: what a rule for everyone hides from strangers, nobody opens to them without the right for that. */
  aroundRule?<T>(baseId: Id<'base'>, by: Id<'user'>, work: () => T): T & Warned;
}
/** `affected`: people whose rights this touches. Nobody, if it was like this before. `losing`: those of them whose sessions end, which `accounts` does. */
export interface Changed { affected: Id<'user'>[]; losing: Id<'user'>[] }
/** What it means for people without an account, in the past tense: it is done. */
export interface Warned { warnings: string[] }
export interface Saved<K extends 'grant' | 'rule' | 'role'> extends Changed { id: Id<K> }

/** What one operation needs to check itself. Made inside its transaction, so it sees the state it changes. */
export interface Check { store: AccessStore; reader: Reader; who: Who; userId: Id<'user'>; at: string }

export const missing = (): AppError => new AppError('notFound', 'Not found');

/** Only a signed-in person changes rights: no token, no automation, and not while viewing as someone else. */
export function inChange<T>({ store, now }: Omit<ChangeParts, 'opening'>, actor: Actor, work: (check: Check) => T): T {
  if (actor.kind !== 'user' || actor.viewingAs) throw new AppError('notAllowed', 'Only a signed-in person can change rights');
  return store.transaction(() => {
    const reader = createReader(store);
    return work({ store, reader, who: whoIs(reader, actor), userId: actor.userId, at: now().toISOString() });
  });
}

/** Has a role here or on a table or base inside it. A role on an interface shows the interface only, not the base behind it. */
export function sees({ reader, who }: Check, scope: Scope): boolean {
  if (rightsAt(reader, who, scope)?.open) return true;
  return (who.person?.roleGrants ?? []).some((grant) => {
    if (grant.scope.level === 'interface') return false;
    const inside = reader.livePlace(grant.scope)?.path.some((step) => sameScope(step, scope));
    return inside === true && rightsAt(reader, who, grant.scope)?.open === true;
  });
}

/** access.manage in the place itself. For rules. */
export function needManage(check: Check, scope: Scope): void {
  if (rightsAt(check.reader, check.who, scope)?.has('access.manage') !== true) refuse(check, scope);
}
export function managesGrants({ reader, who }: Check, scope: Scope): boolean {
  const place = reader.livePlace(scope);
  return place !== null && grantRightsIn(reader, who, place).manages;
}
/** Both the place in the path and the one the grant is about: the Owner of a base may be limited on one of its tables. */
export function needGrants(check: Check, path: PathScope, scope: Scope = path): void {
  if (!managesGrants(check, path)) refuse(check, path);
  if (!isInside(check.reader, path, scope)) throw missing();
  if (!managesGrants(check, scope)) refuse(check, scope);
}
/** Missing and invisible look the same. Only who can see a place learns that they may not manage it. */
function refuse(check: Check, scope: Scope): never {
  if (!sees(check, scope)) throw missing();
  throw new AppError('notAllowed', 'You cannot manage access here');
}
export function needInstallation(check: Check, permission: Extract<Permission, 'users.manage' | 'settings.manage'>): void {
  if (!decide(check.reader, check.who, permission, null).allowed) throw new AppError('notAllowed', 'You cannot manage users');
}

/** The place in the path or something in it that is not in the trash. */
export function isInside(reader: Reader, path: PathScope, scope: Scope): boolean {
  return reader.livePlace(scope)?.path.some((step) => sameScope(step, path)) === true;
}

export function needPrincipal({ store }: Check, principal: Principal): void {
  if (principal.type === 'group') { if (!store.groupExists(principal.id)) throw missing(); return; }
  const status = store.userStatus(principal.id);
  if (status === null || status === 'removed') throw missing();
  if (status !== 'active') throw new AppError('invalidValue', 'This account is not active');
}

/** Nobody gives, and nobody takes from others, what they don't have themselves. */
export function needWithin({ reader, who }: Check, change: RightsChange): void {
  const { gives, takes } = createMeasure(reader, who)(change);
  if (gives.length > 0) throw new AppError('notAllowed', 'This would give someone rights that you do not have yourself');
  if (takes.length > 0) throw new AppError('notAllowed', 'This would take rights from someone that you do not have yourself');
}
