import { ROUTES } from '@sharetable/shared';
import type { AccessRouteName, Id, InstallationPermission } from '@sharetable/shared';
import type { AccessChanges } from '../access/changes/index.ts';
import type { PathScope } from '../access/changes/check.ts';
import { everyone, peopleInBase } from '../access/people.ts';
import { endSessionsOf, recorded } from '../accounts/index.ts';
import type { Accounts } from '../accounts/index.ts';
import type { AccessStore } from '../data/access/store.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { pathId } from './content.ts';

type Name = Exclude<AccessRouteName, 'startViewAs' | 'stopViewAs'>;
type Changing = { [N in Name]: (typeof ROUTES)[N] extends { audit: string } ? N : never }[Name];
interface AccessParts {
  accounts: Accounts; store: AccessStore; changes: AccessChanges;
  /** After the change is saved: open connections are judged anew. */ accessChanged(): void;
}
interface Result { id?: string; warnings?: string[]; losing: Iterable<Id<'user'>> }
/** Only something new has an ID to tell, and only a rule has something to say. */
type Told<R extends Result> = R extends { warnings: string[] } ? Pick<R, Extract<keyof R, 'id' | 'warnings'>> : R extends { id: string } ? Pick<R, 'id'> : undefined;

export function accessHandlers({ accounts, store, changes, accessChanged }: AccessParts): Pick<Handlers, Name> {
  /** The change, its audit entry and the end of sessions are one transaction. Whoever loses something has to sign in again, except whoever makes the change. */
  function change<R extends Result>(name: Changing, input: HandlerInput, details: Record<string, unknown>, work: () => R): Told<R> {
    const { actor, address, params } = input;
    input.auditWritten();
    const { id, warnings } = recorded(accounts, { userId: actor.kind === 'user' ? actor.userId : null, action: (ROUTES[name] as { audit: string }).audit, targetId: Object.values(params).at(-1) ?? null, address }, (note) => {
      const result = work();
      endSessionsOf(accounts, result.losing, actor.kind === 'user' ? actor.sessionId : undefined);
      note({ ...details, ...(result.id ? { id: result.id } : {}) });
      return result;
    });
    accessChanged();
    return (id === undefined && !warnings ? undefined : { ...(id === undefined ? {} : { id }), ...(warnings ? { warnings } : {}) }) as Told<R>;
  }
  const workspace = (input: HandlerInput): PathScope => ({ level: 'workspace', id: pathId(input, 'workspaceId') });
  const base = (input: HandlerInput): PathScope => ({ level: 'base', id: pathId(input, 'baseId') });

  return {
    listRoles: () => ({ roles: changes.listRoles().map(({ ref, name, rank, permissions }) => ({ id: ref, name, rank, permissions: [...permissions], builtIn: !ref.startsWith('rol') })) }),
    createRole: (input) => change('createRole', input, input.body, () => changes.createRole(input.actor, input.body)),
    updateRole: (input) => change('updateRole', input, input.body, () => changes.updateRole(input.actor, pathId(input, 'roleId'), input.body)),
    removeRole: (input) => change('removeRole', input, {}, () => changes.removeRole(input.actor, pathId(input, 'roleId'))),

    listWorkspaceAccess: (input) => changes.listWorkspace(input.actor, { level: 'workspace', id: pathId(input, 'workspaceId') }),
    explainInWorkspace(input) { input.note(input.body, input.body.userId); return changes.explainIn(input.actor, workspace(input), input.body.userId, input.body.target); },
    grantInWorkspace: (input) => change('grantInWorkspace', input, input.body, () => changes.grantRole(input.actor, workspace(input), input.body)),
    revokeInWorkspace: (input) => change('revokeInWorkspace', input, {}, () => changes.revokeRole(input.actor, workspace(input), pathId(input, 'grantId'))),
    grantSeparateInWorkspace: (input) => change('grantSeparateInWorkspace', input, input.body, () => changes.grantSeparate(input.actor, workspace(input), input.body)),
    revokeSeparateInWorkspace: (input) => change('revokeSeparateInWorkspace', input, {}, () => changes.revokeSeparate(input.actor, workspace(input), pathId(input, 'grantId'))),

    listBaseAccess: (input) => changes.listAccess(input.actor, base(input)),
    grantInBase: (input) => change('grantInBase', input, input.body, () => changes.grantRole(input.actor, base(input), input.body)),
    revokeInBase: (input) => change('revokeInBase', input, {}, () => changes.revokeRole(input.actor, base(input), pathId(input, 'grantId'))),
    grantSeparateInBase: (input) => change('grantSeparateInBase', input, input.body, () => changes.grantSeparate(input.actor, base(input), input.body)),
    revokeSeparateInBase: (input) => change('revokeSeparateInBase', input, {}, () => changes.revokeSeparate(input.actor, base(input), pathId(input, 'grantId'))),
    setFieldRule: (input) => change('setFieldRule', input, input.body, () => changes.setFieldRule(input.actor, pathId(input, 'baseId'), input.body)),
    // The filter can have values from records in it, so the log only says that there is one.
    setRecordRule(input) {
      const { open, ...rule } = input.body;
      return change('setRecordRule', input, { ...input.body, records: typeof rule.records === 'string' ? rule.records : 'filter' }, () => changes.setRecordRule(input.actor, pathId(input, 'baseId'), rule, open));
    },
    removeRule: (input) => change('removeRule', input, input.query, () => changes.removeRule(input.actor, pathId(input, 'baseId'), pathId(input, 'ruleId'), input.query.open)),

    peopleInWorkspace: () => everyone(store),
    peopleInBase: (input) => peopleInBase(store, input.actor, pathId(input, 'baseId')),
    explainAccess(input) { input.note(input.body, input.body.userId); return accounts.access.explain(input.actor, input.body.userId, input.body.target); },

    listInstallationGrants: (input) => ({ permissions: changes.listInstallation(input.actor).map(({ id, principal, permission }) => ({ id, principal, permission: permission as InstallationPermission })) }),
    grantInstallation: (input) => change('grantInstallation', input, input.body, () => changes.grantInstallation(input.actor, input.body)),
    revokeInstallation: (input) => change('revokeInstallation', input, {}, () => changes.revokeInstallation(input.actor, pathId(input, 'grantId'))),
  };
}
