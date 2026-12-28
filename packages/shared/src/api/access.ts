import type { roleGrantSchema } from '../access/rules.ts';
import type { InstallationPermission, ScopedPermission, SeparatePermission } from '../access/permissions.ts';
import type { fieldRuleSchema, recordRuleSchema, Scope } from '../access/rules.ts';
import type { Id } from '../model/ids.ts';
import type { NamedUser } from './comments.ts';

/** What the routes for roles, rules and people answer. */
export interface RoleSummary { id: string; name: string; rank: number; permissions: ScopedPermission[]; builtIn: boolean }
type RecordRuleBody = ReturnType<typeof recordRuleSchema.parse>;
type RoleGrantBody = ReturnType<typeof roleGrantSchema.parse>;
export type RoleGrantEntry = RoleGrantBody & { id: Id<'grant'> };
type SeparateGrantEntry = Pick<RoleGrantBody, 'principal' | 'scope'> & { id: Id<'grant'>; permission: SeparatePermission };
export interface InstallationGrantEntry { id: Id<'grant'>; principal: RoleGrantBody['principal']; permission: InstallationPermission }
export interface AccessAnswer {
  roles: RoleGrantEntry[]; permissions: SeparateGrantEntry[];
  /** Only for a base, and only for someone who can change them. */ fieldRules: (ReturnType<typeof fieldRuleSchema.parse> & { id: Id<'rule'> })[];
  recordRules: (Omit<RecordRuleBody, 'records'> & { id: Id<'rule'>; /** null: it can't be read any more, so nobody it is about sees a record. */ records: RecordRuleBody['records'] | null })[];
}
/** `name` null: this person manages access in the workspace, but can't open this one. */
interface BaseBelow { id: Id<'base'>; name: string | null; /** Field and record rules in it. null: this person can't change them, so they aren't told. */ rules: number | null }
/** A table or an interface where something was given. */
interface PartBelow { id: Id<'table'> | Id<'interface'>; baseId: Id<'base'>; name: string | null }
export interface WorkspaceAccessAnswer extends AccessAnswer { bases: BaseBelow[]; parts: PartBelow[] }
/** Somebody gave this person a role or a separate permission, directly or through a group, and they still have it. One of `role` and `permission` is there. */
export interface AccessNews {
  id: Id<'notification'>; at: string; unread: boolean;
  /** null: somebody this person doesn't know, or an account that is gone. */ by: NamedUser | null;
  role: Pick<RoleSummary, 'id' | 'name' | 'builtIn'> | null; permission: SeparatePermission | null;
  /** Where, with its name. `baseId`: the base it is in, or the base itself. `baseName`: for a table. */ scope: Scope; name: string; baseId: Id<'base'> | null; baseName: string | null;
}
/** Active people only. Groups are only listed for someone who shares or manages access. */
export interface PeopleAnswer { users: { id: Id<'user'>; name: string }[]; groups: { id: Id<'group'>; name: string }[] }
