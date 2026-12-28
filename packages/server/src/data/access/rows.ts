import type {
  BuiltInRole, FieldAccess, FieldType, Id, InstallationPermission, principalSchema, rulePrincipalSchema, Scope, SeparatePermission, TokenReach,
} from '@sharetable/shared';

/** What the store returns. Exactly what is in the database, without any meaning added. */
export type Principal = ReturnType<typeof principalSchema.parse>;
export type RulePrincipal = ReturnType<typeof rulePrincipalSchema.parse>;
/** A built-in name or the ID of a custom role. */
export type RoleRef = BuiltInRole | Id<'role'>;
export type UserStatus = 'active' | 'suspended' | 'removed';

export interface RoleGrant { id: Id<'grant'>; principal: Principal; scope: Scope; role: RoleRef }
/** scope null: the whole installation. */
export interface SeparateGrant { id: Id<'grant'>; principal: Principal; scope: Scope | null; permission: SeparatePermission | InstallationPermission }
export interface CustomRole { id: Id<'role'>; name: string; rank: number; permissions: readonly string[] }

export interface FieldRule { id: Id<'rule'>; principal: RulePrincipal; fieldId: Id<'field'>; access: FieldAccess }
/** `records` is "all", "none" or a filter, unchecked. */
export interface RecordRule { id: Id<'rule'>; principal: RulePrincipal; tableId: Id<'table'>; records: unknown }

/** Where something sits. `path` goes from the workspace down to the thing itself. `inTrash` also when something above it is there. */
export interface Place { path: readonly Scope[]; baseId: Id<'base'> | null; inTrash: boolean }
export interface AccessField { id: Id<'field'>; tableId: Id<'table'>; type: FieldType; options: unknown; inTrash: boolean }
/** draft and published are unchecked page configurations. */
export interface AccessPage { interfaceId: Id<'interface'>; draft: unknown; published: unknown; inTrash: boolean }
export interface AccessToken extends Required<TokenReach> { userId: Id<'user'> }
