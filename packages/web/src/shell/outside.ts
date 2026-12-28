import type { Id, WorkspaceSummary } from '@sharetable/shared';
import { useWorkspaces } from '../state/places.ts';

const bases = (workspaces: readonly WorkspaceSummary[] | null) => (workspaces ?? []).flatMap((workspace) => workspace.bases);
/** Somebody who has interfaces and nothing else: a client, for example. They don't need to know what a workspace or a base is, and the server doesn't tell them any name of one. */
export const isOutside = (workspaces: readonly WorkspaceSummary[] | null): boolean =>
  workspaces !== null && workspaces.length > 0 && workspaces.every(({ permissions }) => permissions.length === 0) && bases(workspaces).every(({ onlyInterfaces }) => onlyInterfaces);
/** The one base with everything that such a person has. */
export const onlyBase = (workspaces: readonly WorkspaceSummary[] | null): Id<'base'> | null => {
  const all = bases(workspaces);
  return isOutside(workspaces) && all.length === 1 ? all[0]?.id ?? null : null;
};
export const useIsOutside = (): boolean => isOutside(useWorkspaces().data);
export const useOnlyBase = (): Id<'base'> | null => onlyBase(useWorkspaces().data);
/** Whoever has only interfaces of this base, whatever else they have elsewhere. */
export const useOnlyHasInterfacesOf = (baseId: Id<'base'>): boolean => bases(useWorkspaces().data).some(({ id, onlyInterfaces }) => id === baseId && onlyInterfaces === true);
