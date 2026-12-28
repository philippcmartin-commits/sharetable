import { list, locale, t } from '@sharetable/shared';
import type { Id, PeopleAnswer, RoleSummary, Scope, WorkspaceAccessAnswer } from '@sharetable/shared';
import { PERMISSION_TEXTS } from '../../admin/permissionTexts.ts';
import { principalName, roleName } from '../principals.ts';
import type { GrantPrincipal } from '../principals.ts';

type Grant = WorkspaceAccessAnswer['roles'][number];
/** One role or right that was given below the workspace. `what`: in words. `where` null: on the base itself. */
export interface OwnGrant {
  id: Id<'grant'>; kind: 'role' | 'right'; principal: GrantPrincipal; who: string; what: string;
  /** What the same person or group has from the workspace, and doesn't have here. */ instead: string | null; where: string | null;
}
export interface BaseRow { id: Id<'base'>; /** null: whoever looks can't open it. */ name: string | null; own: OwnGrant[]; rules: number }

const same = (a: GrantPrincipal, b: GrantPrincipal): boolean => a.type === b.type && a.id === b.id;
const byText = (a: string, b: string): number => a.localeCompare(b, locale());
export const shownBase = (name: string | null): string => name ?? t('A base that you can\'t open');

/** What is different in each base of the workspace. Bases without a name come last. */
export function basesBelow({ bases, parts, roles: given, permissions }: WorkspaceAccessAnswer, roles: readonly RoleSummary[], people: PeopleAnswer): BaseRow[] {
  const baseOf = (scope: Scope): Id<'base'> | null => (scope.level === 'base' ? scope.id : parts.find(({ id }) => id === scope.id)?.baseId ?? null);
  const whereOf = (scope: Scope): string | null => {
    if (scope.level === 'base') return null;
    const name = parts.find(({ id }) => id === scope.id)?.name ?? null;
    if (scope.level === 'interface') return name === null ? t('an interface that you can\'t open') : t('the interface {name}', { name });
    return name === null ? t('a table that you can\'t open') : t('the table {name}', { name });
  };
  const fromAbove = (principal: GrantPrincipal): Grant | undefined => given.find((grant) => grant.scope.level === 'workspace' && same(grant.principal, principal));
  return bases.map(({ id, name, rules }): BaseRow => {
    const inside = <T extends { scope: Scope }>(all: readonly T[]): T[] => all.filter(({ scope }) => scope.level !== 'workspace' && baseOf(scope) === id);
    const own = [
      ...inside(given).map((grant): OwnGrant => {
        const above = fromAbove(grant.principal);
        return { id: grant.id, kind: 'role', principal: grant.principal, who: principalName(grant.principal, people, roles), what: roleName(roles, grant.role), where: whereOf(grant.scope),
          instead: above && above.role !== grant.role ? roleName(roles, above.role) : null };
      }),
      ...inside(permissions).map((grant): OwnGrant => (
        { id: grant.id, kind: 'right', principal: grant.principal, who: principalName(grant.principal, people, roles), what: PERMISSION_TEXTS[grant.permission].label, instead: null, where: whereOf(grant.scope) })),
    ];
    return { id, name, rules: rules ?? 0, own: own.sort((a, b) => byText(a.who, b.who) || byText(a.where ?? '', b.where ?? '') || byText(a.what, b.what)) };
  }).sort((a, b) => Number(a.name === null) - Number(b.name === null) || byText(a.name ?? '', b.name ?? '') || a.id.localeCompare(b.id));
}
export const isDifferent = ({ own, rules }: BaseRow): boolean => own.length > 0 || rules > 0;

/** A role on the workspace doesn't reach a base in which the same person or group has one of their own. */
export function apartBelow(answer: WorkspaceAccessAnswer, roles: readonly RoleSummary[], people: PeopleAnswer, principal: GrantPrincipal, scope: Scope): string {
  if (scope.level !== 'workspace') return '';
  const own = answer.roles.filter((grant) => grant.scope.level === 'base' && same(grant.principal, principal))
    .map((grant) => t('{base} ({role})', { base: shownBase(answer.bases.find(({ id }) => id === grant.scope.id)?.name ?? null), role: roleName(roles, grant.role) }));
  return own.length === 0 ? '' : t('{who} already has another role in some bases, and it counts there instead: {bases}.', { who: principalName(principal, people, roles), bases: list(own.sort(byText)) });
}

export function grantLine({ who, what, instead, where }: OwnGrant): string {
  if (where !== null) return t('{who}: {what} on {where}', { who, what, where });
  return instead === null ? t('{who}: {what}', { who, what }) : t('{who}: {what} instead of {other}', { who, what, other: instead });
}
