import type { AccessAnswer, Actor, Explanation, Id, Scope, SeparatePermission, WorkspaceAccessAnswer } from '@sharetable/shared';
import { recordRuleSchema } from '@sharetable/shared';
import { rightsAt } from '../decide.ts';
import { explainGrants } from '../explain.ts';
import { inChange, managesGrants, needGrants, sees } from './check.ts';
import type { ChangeParts, Check, PathScope } from './check.ts';

type WorkspaceScope = Extract<Scope, { level: 'workspace' }>;

export function accessLists(parts: ChangeParts) {
  const listed = (check: Check, path: PathScope): AccessAnswer => {
    const { store, reader, who } = check;
    needGrants(check, path);
    const list: AccessAnswer = { roles: [], permissions: [], fieldRules: [], recordRules: [] };
    const inBase = (baseId: Id<'base'>): Scope[] => [
      { level: 'base', id: baseId }, ...store.tablesOf(baseId).map((id) => ({ level: 'table', id }) as const), ...store.interfacesOf(baseId).map((id) => ({ level: 'interface', id }) as const),
    ];
    const manages = (scope: Scope): boolean => rightsAt(reader, who, scope)?.has('access.manage') === true;
    const withRules = path.level === 'base' && manages(path);
    for (const scope of path.level === 'base' ? inBase(path.id) : [path, ...store.basesOf(path.id).flatMap(inBase)]) {
      if (!managesGrants(check, scope)) continue;
      list.roles.push(...store.roleGrantsAt(scope));
      // On a place there are only separate permissions, never those for the installation.
      list.permissions.push(...store.separateGrantsAt(scope).map(({ id, principal, permission }) => ({ id, principal, scope, permission: permission as SeparatePermission })));
      if (scope.level !== 'table' || !withRules || !manages(scope)) continue;
      const live = new Set(reader.liveFields(scope.id).map((field) => field.id));
      list.fieldRules.push(...reader.rules(scope.id).fields.filter((rule) => live.has(rule.fieldId)));
      list.recordRules.push(...reader.rules(scope.id).records.map((rule) => ({ ...rule, records: recordRuleSchema.shape.records.safeParse(rule.records).data ?? null })));
    }
    return list;
  };
  return {
    /**
     * What was given in the place and everything in it, without places where the person can't give anything or that are in the trash.
     * For a base also the rules of tables where they may change them.
     */
    listAccess: (actor: Actor, path: PathScope): AccessAnswer => inChange(parts, actor, (check) => listed(check, path)),
    /** The same, with what stands below. Whoever manages the workspace may be shut out of a base: they can change that, but aren't told its name. */
    listWorkspace: (actor: Actor, path: WorkspaceScope): WorkspaceAccessAnswer => inChange(parts, actor, (check) => {
      const { store, reader, who } = check;
      const list = listed(check, path);
      const named = (scope: Scope): string | null => ((scope.level === 'interface' ? rightsAt(reader, who, scope)?.open : sees(check, scope)) ? store.nameOf(scope) : null);
      const bases = store.basesOf(path.id).map((id) => ({ level: 'base', id }) as const).filter((base) => reader.livePlace(base) !== null).map((base) => {
        const rules = rightsAt(reader, who, base)?.has('access.manage') ? listed(check, base) : null;
        return { id: base.id, name: named(base), rules: rules && rules.fieldRules.length + rules.recordRules.length };
      });
      const parts = new Map([...list.roles, ...list.permissions].flatMap(({ scope }) => (scope.level === 'table' || scope.level === 'interface' ? [[scope.id, scope] as const] : [])));
      return { ...list, bases, parts: [...parts.values()].flatMap((scope) => { const baseId = reader.livePlace(scope)?.baseId; return baseId ? [{ id: scope.id, baseId, name: named(scope) }] : []; }) };
    }),
    /** Why somebody may do something in a place. Everything it names can be listed in the same place. */
    explainIn: (actor: Actor, path: PathScope, asUser: Id<'user'>, scope: Scope): Explanation => inChange(parts, actor, (check) => {
      needGrants(check, path, scope);
      return explainGrants(check.reader, asUser, scope);
    }),
  };
}
