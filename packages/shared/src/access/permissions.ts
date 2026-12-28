/** What a role can contain. Names are stored, so never rename one without a migration. */
const ROLE_PERMISSIONS = [
  'record.read', 'record.create', 'record.update', 'record.delete',
  'comment.create', 'view.personal', 'view.manage', 'schema.manage', 'interface.edit', 'base.manage', 'access.manage',
] as const;

/** Off for everyone except Owners until someone grants them, whatever the role. They apply inside a scope. */
export const SEPARATE_PERMISSIONS = ['export', 'token.create', 'automation.edit', 'script.edit', 'mail.send', 'form.publishLink', 'extension.edit', 'interface.share'] as const;
/** Apply to the whole installation. No role contains them, not even Owner, because roles only apply inside a scope. */
export const INSTALLATION_PERMISSIONS = ['users.manage', 'settings.manage'] as const;

export type RolePermission = (typeof ROLE_PERMISSIONS)[number];
export type SeparatePermission = (typeof SEPARATE_PERMISSIONS)[number];
export type InstallationPermission = (typeof INSTALLATION_PERMISSIONS)[number];
/** What a role can contain and what is checked inside a scope. */
export type ScopedPermission = RolePermission | SeparatePermission;
export type Permission = ScopedPermission | InstallationPermission;
export const SCOPED_PERMISSIONS = [...ROLE_PERMISSIONS, ...SEPARATE_PERMISSIONS] as const;

export const BUILT_IN_ROLES = ['none', 'viewer', 'commenter', 'editor', 'creator', 'owner'] as const;
export type BuiltInRole = (typeof BUILT_IN_ROLES)[number];

const viewer = ['record.read', 'view.personal'] as const;
const commenter = [...viewer, 'comment.create'] as const;
const editor = [...commenter, 'record.create', 'record.update', 'record.delete'] as const;
const creator = [...editor, 'view.manage', 'schema.manage', 'interface.edit', 'base.manage'] as const;

export const BUILT_IN_ROLE_PERMISSIONS: Record<BuiltInRole, ReadonlySet<ScopedPermission>> = {
  none: new Set(),
  viewer: new Set<ScopedPermission>(viewer),
  commenter: new Set<ScopedPermission>(commenter),
  editor: new Set<ScopedPermission>(editor),
  creator: new Set<ScopedPermission>(creator),
  owner: new Set(SCOPED_PERMISSIONS),
};

/** Decides "the highest role applies" within one level. Custom roles get a rank from 1 to 99. Same rank: the permissions of both apply. */
export const BUILT_IN_ROLE_RANK: Record<BuiltInRole, number> = { none: 0, viewer: 20, commenter: 40, editor: 60, creator: 80, owner: 100 };
