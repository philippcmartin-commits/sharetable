import { t } from '@toastable/shared';
import type { BaseDescription, Id, ScopedPermission, TableDescription, ViewDescription } from '@toastable/shared';
import { useWorkspaces } from '../state/places.ts';
import { signedInAs } from '../state/session.ts';

/** Only decides what the app offers; the server checks each request. While someone looks at the base as another person nothing can be changed. */
export const may = (place: { permissions: readonly ScopedPermission[] }, permission: ScopedPermission): boolean => place.permissions.includes(permission) && !signedInAs()?.viewingAs;

/** Shared views belong to those who manage views, personal ones to their owner, who is the only one that sees them. */
export const mayChangeView = (table: TableDescription, view: ViewDescription): boolean => may(table, view.personal ? 'view.personal' : 'view.manage');
export const LOCKED = { personal: t('This view is locked. Unlock it to change what it shows.'), shared: t('This view is locked. Whoever manages the views of this table can unlock it.') };
/** A table or the whole base by link: it makes an interface, and opens it to everybody with the link. */
export const mayShareByLink = (base: BaseDescription): boolean => may(base, 'interface.edit') && may(base, 'interface.share');
/** Whoever writes scripts has their own secrets and those shared with them. Whoever manages the access sees all, and can end their use. */
export const mayOpenSecrets = (base: { permissions: readonly ScopedPermission[] }): boolean => may(base, 'script.edit') || may(base, 'access.manage');
export const mayOpenAddresses = (base: { permissions: readonly ScopedPermission[] }): boolean => may(base, 'script.edit') || signedInAs()?.canManageSettings === true;
/** Whoever may do one of both finds the menu, also without the right to build automations. */
export const mayOpenScriptsMenu = (base: { permissions: readonly ScopedPermission[] }): boolean => mayOpenSecrets(base) || mayOpenAddresses(base);
/** Snapshots and the report of arrival show everything in the base. The server says who sees everything, and nobody does it as somebody else. */
export const mayUseSnapshots = (base: BaseDescription): boolean => base.whole === true && !signedInAs()?.viewingAs;
/** For a snapshot that becomes a base again, and for a duplicate of a base. */
export const useMayMakeBase = (workspaceId: Id<'workspace'>): boolean => useWorkspaces().data?.find(({ id }) => id === workspaceId)?.permissions.includes('base.manage') === true;
/** A ZIP file has everything too, and it leaves the server. */
export const mayPackBase = (base: BaseDescription): boolean => mayUseSnapshots(base) && may(base, 'export');
