import { locale, t } from '@sharetable/shared';
import type { AccessAnswer, BaseDescription, Id, PeopleAnswer, RoleSummary, Scope } from '@sharetable/shared';

/** Who a field or record rule can name. */
export type RulePrincipal = AccessAnswer['fieldRules'][number]['principal'];
/** Who can receive a role or a separate permission. */
export type GrantPrincipal = Extract<RulePrincipal, { type: 'user' | 'group' }>;
/** A built-in role name or the ID of a custom role. */
export type RoleRef = Extract<RulePrincipal, { type: 'role' }>['id'];
type BaseLike = Pick<BaseDescription, 'name' | 'tables'>;

const REMOVED = { user: t('A removed user'), group: t('A removed group'), role: t('A removed role') } as const;

const BUILT_IN: Readonly<Record<string, string>> = {
  none: t('No access'), viewer: t('Viewer'), commenter: t('Commenter'), editor: t('Editor'), creator: t('Creator'), owner: t('Owner'),
};
/** The server only knows the English names of the built-in roles. The name of any other role is what somebody typed. */
export const nameOfRole = ({ id, name, builtIn }: Pick<RoleSummary, 'id' | 'name' | 'builtIn'>): string => (builtIn ? BUILT_IN[id] ?? name : name);

export function roleName(roles: readonly RoleSummary[], id: string): string {
  const role = roles.find((one) => one.id === id);
  return role ? nameOfRole(role) : REMOVED.role;
}

/** A name a person reads, with the kind when it could be mistaken for a user name. */
export function principalName(principal: RulePrincipal, people: PeopleAnswer, roles: readonly RoleSummary[]): string {
  switch (principal.type) {
    case 'everyone': return t('Everyone');
    case 'user': return people.users.find((user) => user.id === principal.id)?.name ?? REMOVED.user;
    case 'group': {
      const name = people.groups.find((group) => group.id === principal.id)?.name;
      return name === undefined ? REMOVED.group : t('{name} (group)', { name });
    }
    case 'role': {
      const role = roles.find((one) => one.id === principal.id);
      return role === undefined ? REMOVED.role : t('{name} (role)', { name: nameOfRole(role) });
    }
  }
}

/** Who has to sign in again when a role or a right of this user or group changes, for `signOutText`. */
export function concernedBy(principal: GrantPrincipal, people: PeopleAnswer): { id: string; name: string } {
  if (principal.type === 'user') return { id: principal.id, name: principalName(principal, people, []) };
  const name = people.groups.find(({ id }) => id === principal.id)?.name;
  return { id: principal.id, name: name === undefined ? t('Everyone in the group') : t('Everyone in {name}', { name }) };
}

export function scopeLabel(scope: Scope, base: BaseLike): string {
  switch (scope.level) {
    case 'workspace': return t('Workspace');
    case 'base': return base.name;
    case 'table': return base.tables.find((table) => table.id === scope.id)?.name ?? t('Unknown table');
    case 'interface': return t('Interface');
  }
}

export function principalOption(principal: RulePrincipal): string {
  return principal.type === 'everyone' ? 'everyone' : `${principal.type}:${principal.id}`;
}

export function principalFromOption(value: string): RulePrincipal | null {
  if (value === 'everyone') return { type: 'everyone' };
  const cut = value.indexOf(':');
  if (cut <= 0) return null;
  const type = value.slice(0, cut);
  const id = value.slice(cut + 1);
  if (id === '') return null;
  if (type === 'user') return { type: 'user', id: id as Id<'user'> };
  if (type === 'group') return { type: 'group', id: id as Id<'group'> };
  if (type === 'role') return { type: 'role', id: id as RoleRef };
  return null;
}

export function grantPrincipalOption(principal: GrantPrincipal): string {
  return `${principal.type}:${principal.id}`;
}

export function grantPrincipalFromOption(value: string): GrantPrincipal | null {
  const principal = principalFromOption(value);
  return principal !== null && principal.type !== 'everyone' && principal.type !== 'role' ? principal : null;
}

const byName = <T extends { name: string }>(a: T, b: T): number => a.name.localeCompare(b.name, locale());

/** Choices for a field or record rule: everyone, roles, users and groups. */
export function rulePrincipalOptions(people: PeopleAnswer, roles: readonly RoleSummary[]): readonly (readonly [string, string])[] {
  return [
    ['everyone', t('Everyone')] as const,
    ...roles.map((role) => [`role:${role.id}`, t('Role: {name}', { name: nameOfRole(role) })] as const),
    ...people.users.toSorted(byName).map((user) => [`user:${user.id}`, user.name] as const),
    ...people.groups.toSorted(byName).map((group) => [`group:${group.id}`, t('{name} (group)', { name: group.name })] as const),
  ];
}

/** Choices for a role or separate permission: users and groups only. */
export function grantPrincipalOptions(people: PeopleAnswer): readonly (readonly [string, string])[] {
  return [
    ...people.users.toSorted(byName).map((user) => [`user:${user.id}`, user.name] as const),
    ...people.groups.toSorted(byName).map((group) => [`group:${group.id}`, t('{name} (group)', { name: group.name })] as const),
  ];
}

export function roleOptions(roles: readonly RoleSummary[]): readonly (readonly [RoleRef, string])[] {
  return roles.map((role) => [role.id as RoleRef, nameOfRole(role)] as const);
}

/** An option of `scopeOptions`, or a scope with its level, for a workspace. */
export const wholeOption = ({ level, id }: Scope): string => `${level}:${id}`;
/** Where a grant applies: the whole base or one of its tables. */
export function scopeOptions(base: BaseLike): readonly (readonly [string, string])[] {
  return [
    ['base', t('The whole base')] as const,
    ...base.tables.map((table) => [`table:${table.id}`, t('Table: {name}', { name: table.name })] as const),
  ];
}

export function scopeOptionValue(scope: Scope): string {
  return scope.level === 'base' ? 'base' : `${scope.level}:${scope.id}`;
}

/** `baseId`: what "base" means. */
export function scopeOfOption(value: string, baseId: Id<'base'> | null): Scope | null {
  if (value === 'base' && baseId) return { level: 'base', id: baseId };
  const cut = value.indexOf(':');
  if (cut <= 0) return null;
  const level = value.slice(0, cut);
  const id = value.slice(cut + 1);
  if (id === '') return null;
  if (level === 'table') return { level: 'table', id: id as Id<'table'> };
  if (level === 'interface') return { level: 'interface', id: id as Id<'interface'> };
  if (level === 'base') return { level: 'base', id: id as Id<'base'> };
  if (level === 'workspace') return { level: 'workspace', id: id as Id<'workspace'> };
  return null;
}
