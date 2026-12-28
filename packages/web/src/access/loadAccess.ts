import type { AccessAnswer, Id, PeopleAnswer, RoleSummary } from '@sharetable/shared';
import { ApiError } from '../api/ApiError.ts';
import { call } from '../api/call.ts';

/** Given on the workspace, so it counts in each of its bases. */
type FromWorkspace = Pick<AccessAnswer, 'roles' | 'permissions'>;
export interface AccessState {
  roles: RoleSummary[]; people: PeopleAnswer; access: AccessAnswer;
  /** null: this person may not know who has access from there. That is something else than nobody. */ workspace: FromWorkspace | null;
}
export async function loadAccess(baseId: Id<'base'>, workspaceId: Id<'workspace'>): Promise<AccessState> {
  const [{ roles }, people, access, workspace] = await Promise.all([
    call('listRoles'), call('peopleInBase', { params: { baseId } }), call('listBaseAccess', { params: { baseId } }), fromWorkspace(workspaceId),
  ]);
  return { roles, people, access, workspace };
}
async function fromWorkspace(workspaceId: Id<'workspace'>): Promise<FromWorkspace | null> {
  try {
    const { roles, permissions } = await call('listWorkspaceAccess', { params: { workspaceId } });
    // The answer also has what was given in the bases.
    return { roles: roles.filter(({ scope }) => scope.level === 'workspace'), permissions: permissions.filter(({ scope }) => scope.level === 'workspace') };
  } catch (error) {
    if (error instanceof ApiError && (error.code === 'notAllowed' || error.code === 'notFound')) return null;
    throw error;
  }
}
