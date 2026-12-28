import { t } from '@sharetable/shared';
import type { BaseDescription, BodyInput, Id, Scope } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { scopeOptions } from './principals.ts';
import type { GrantPrincipal } from './principals.ts';

/** Where roles and separate rights are given: a base, or a workspace with everything in it. The sections "People" and "Separate rights" are the same for both. */
export interface GrantPlace {
  /** What the option "base" means. null: a workspace. */ baseId: Id<'base'> | null;
  workspaceId: Id<'workspace'>;
  /** Where something can be given, the usual one first. */ scopes: readonly (readonly [string, string])[];
  /** A sentence about places inside that a grant doesn't reach, because the same person or group has one of their own there. Empty: it reaches all. */
  apart(principal: GrantPrincipal, scope: Scope): string;
  giveRole(body: BodyInput<'grantInBase'>): Promise<unknown>;
  takeRole(id: Id<'grant'>): Promise<unknown>;
  giveRight(body: BodyInput<'grantSeparateInBase'>): Promise<unknown>;
  takeRight(scope: Scope, id: Id<'grant'>): Promise<unknown>;
}

export function basePlaceOf(base: Pick<BaseDescription, 'id' | 'workspaceId' | 'name' | 'tables'>): GrantPlace {
  const { id: baseId, workspaceId } = base;
  const params = { baseId };
  // A right for extensions counts in the whole workspace, also when it is given from the page of a base.
  return {
    baseId, workspaceId, scopes: scopeOptions(base), apart: () => '',
    giveRole: (body) => call('grantInBase', { params, body }),
    takeRole: (grantId) => call('revokeInBase', { params: { baseId, grantId } }),
    giveRight: (body) => (body.scope.level === 'workspace' ? call('grantSeparateInWorkspace', { params: { workspaceId }, body }) : call('grantSeparateInBase', { params, body })),
    takeRight: (scope, grantId) => (scope.level === 'workspace' ? call('revokeSeparateInWorkspace', { params: { workspaceId, grantId } }) : call('revokeSeparateInBase', { params: { baseId, grantId } })),
  };
}

/** `apart`: worked out by `workspace/baseRows.ts` from what was given below. */
export function workspacePlaceOf(workspaceId: Id<'workspace'>, bases: readonly { id: Id<'base'>; name: string }[], apart: GrantPlace['apart']): GrantPlace {
  const params = { workspaceId };
  return {
    baseId: null, workspaceId, apart,
    scopes: [[`workspace:${workspaceId}`, t('The whole workspace')], ...bases.map(({ id, name }) => [`base:${id}`, t('Base: {name}', { name })] as const)], // no text
    giveRole: (body) => call('grantInWorkspace', { params, body }),
    takeRole: (grantId) => call('revokeInWorkspace', { params: { workspaceId, grantId } }),
    giveRight: (body) => call('grantSeparateInWorkspace', { params, body }),
    takeRight: (_scope, grantId) => call('revokeSeparateInWorkspace', { params: { workspaceId, grantId } }),
  };
}
