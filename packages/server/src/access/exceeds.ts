import type { AccessService, Id, InstallationPermission, RightsChange, Scope, ScopedPermission } from '@toastable/shared';
import { INSTALLATION_PERMISSIONS } from '@toastable/shared';
import { affectedBy, grantedTo, placesWithGrants, principalOf } from './change.ts';
import type { Side } from './change.ts';
import { decide, grantRightsIn, rightsAt, rightsIn } from './decide.ts';
import type { GrantRights } from './decide.ts';
import type { Reader } from './reader.ts';
import { basesWithRuleChange, colleaguesAffected, watchedTables } from './ruleChange.ts';
import { installationGrants } from './role.ts';
import { accountOf } from './who.ts';
import type { Who } from './who.ts';

type Excess = ReturnType<AccessService['exceeds']>[number];
/** What a change gives and takes beyond the actor's own rights. Taking matters for grants and for joining a group: nobody can demote someone who has more. */
interface Measured { gives: Excess[]; takes: Excess[] }

/** The answer about the first change that is too much. All of them are compared with the state of now. */
export function exceeds(reader: Reader, actor: Who, changes: readonly RightsChange[]): Excess[] {
  const measure = createMeasure(reader, actor);
  for (const change of changes) {
    const { gives, takes } = measure(change);
    const found = change.kind === 'membership' ? [...gives, ...takes] : gives;
    if (found.length > 0) return found;
  }
  return [];
}

/** What the actor may give and take, and the tables whose rules somebody else manages. */
function measureBy(reader: Reader, rights: (scope: Scope) => GrantRights | null) {
  const known = new Map<string, GrantRights | null>();
  const at = (scope: Scope): GrantRights | null => {
    let found = known.get(scope.id);
    if (found === undefined) { found = rights(scope); known.set(scope.id, found); }
    return found;
  };
  let watching: { tables: ReturnType<typeof watchedTables>; colleagues: ReturnType<typeof colleaguesAffected> } | null = null;
  return {
    holds: (permission: ScopedPermission, scope: Scope): boolean => at(scope)?.holds(permission) === true,
    watched: () => {
      if (!watching) { const tables = watchedTables(reader, (scope) => at(scope)?.manages === true); watching = { tables, colleagues: colleaguesAffected(reader, tables) }; }
      return watching;
    },
  };
}

/**
 * Compares everyone affected before and after a change. Must be asked before the change is written.
 * Things in the trash count here, unlike everywhere else: restoring them later would bring the rights to life.
 * One measure serves a whole operation, so that a group with a thousand members is read once.
 */
export function createMeasure(reader: Reader, actor: Who): (change: RightsChange) => Measured {
  const byGrants = measureBy(reader, (scope) => { const place = reader.place(scope); return place && grantRightsIn(reader, actor, place); });
  const byOwnRights = measureBy(reader, (scope) => {
    const place = reader.place(scope);
    const rights = place && rightsIn(reader, actor, place);
    return rights && { manages: rights.has('access.manage'), holds: rights.has };
  });
  const closed = new Map<string, Id<'base'>[]>();
  /**
   * Where somebody who joins these groups could use a secret that the actor can't. Whoever manages access isn't let off: they may not use every secret either.
   * And whoever has no right to scripts there uses none, whatever is shared with them or was made by them.
   */
  const closedSecrets = (groupIds: readonly Id<'group'>[], sharedWith: Id<'user'> | null = null): Id<'base'>[] => {
    if ((groupIds.length === 0 && !sharedWith) || actor.fixed) return [];
    const person = actor.nothing ? null : actor.person;
    const key = `${groupIds.join()} ${sharedWith ?? ''}`;
    const found = closed.get(key) ?? reader.store.basesOfSharedSecrets(groupIds, person?.userId ?? null, [...person?.groupIds ?? []], sharedWith)
      .filter(({ id, isShared }) => !isShared || !byOwnRights.holds('script.edit', { level: 'base', id })).map(({ id }) => id);
    closed.set(key, found);
    return found;
  };
  const holdsInstallation = (permission: InstallationPermission): boolean => decide(reader, actor, permission, null).allowed;

  return (change) => {
    const [gives, takes] = [new Map<string, Excess>(), new Map<string, Excess>()];
    const note = (list: Map<string, Excess>, userId: Excess['userId'], scope: Scope | null, what: Excess['what']): void => {
      list.set(`${userId} ${scope?.id ?? ''} ${what}`, { userId, scope, what });
    };
    const { holds, watched } = change.kind === 'grant' || change.kind === 'separate' ? byGrants : byOwnRights;

    if (change.kind === 'separate') {
      // Without a role it does nothing yet. It would once somebody else gives the role, so it is checked right away.
      const own = change.scope ? holds(change.permission as ScopedPermission, change.scope) : holdsInstallation(change.permission as InstallationPermission);
      if (!own) note(change.given ? gives : takes, principalOf(change.userOrGroup).id, change.scope, change.permission);
    }

    const all = affectedBy(reader, change);
    // Nobody gets anything by acting on their own account. Removing it can still open something to colleagues.
    const pairs = change.kind === 'account' && !actor.nothing && actor.person?.userId === change.userId ? [] : all;
    for (const pair of pairs) {
      for (const scope of placesWithGrants(pair.before?.person, pair.after?.person, actor.person)) {
        const path = reader.place(scope)?.path;
        if (!path) continue;
        const after = grantedTo(pair.after, path);
        const before = grantedTo(pair.before, path);
        const stayed = pair.stayed === pair.before ? before : grantedTo(pair.stayed, path);
        for (const permission of after) if (!before.has(permission) && !holds(permission, scope)) note(gives, pair.who, scope, permission);
        for (const permission of stayed) if (!after.has(permission) && !holds(permission, scope)) note(takes, pair.who, scope, permission);
      }
      for (const permission of INSTALLATION_PERMISSIONS) {
        const has = (side: Side | null): boolean => side !== null && installationGrants(side.person, permission).length > 0;
        if (has(pair.after) && !has(pair.before) && !holdsInstallation(permission)) note(gives, pair.who, null, permission);
        if (!has(pair.after) && has(pair.stayed) && !holdsInstallation(permission)) note(takes, pair.who, null, permission);
      }
    }

    // Separate permissions decide nothing about rules.
    if (change.kind !== 'separate') {
      const { tables, colleagues } = watched();
      const viewer = actor.nothing ? null : actor.person;
      for (const pair of pairs) for (const base of basesWithRuleChange(tables, pair, change, viewer, reader.role)) note(gives, pair.who, base, 'rule');
      const after = change.kind === 'membership' ? all[0]?.after ?? null : null;
      for (const { userId, base } of colleagues(change, after)) note(gives, userId, base, 'rule');
    }
    if (change.kind === 'membership') {
      const now = reader.person(change.userId).groupIds;
      for (const id of closedSecrets(change.groupIds.filter((one) => !now.has(one)))) note(gives, change.userId, { level: 'base', id }, 'secret');
    }
    // Whoever moves into an account that was set up gets its secrets and those of its groups, if it may use any there.
    // Not asked for somebody who is in already: they notice a new password, and would otherwise never get one from an Owner outside of their group.
    if (change.kind === 'account' && change.action === 'resetLink' && !reader.store.canEnter(change.userId)) {
      const its = accountOf(reader, change.userId);
      for (const id of closedSecrets([...reader.person(change.userId).groupIds], change.userId)) {
        if (rightsAt(reader, its, { level: 'base', id })?.has('script.edit')) note(gives, change.userId, { level: 'base', id }, 'secret');
      }
    }
    return { gives: [...gives.values()], takes: [...takes.values()] };
  };
}
