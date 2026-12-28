import { useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { Id, PeopleAnswer, RoleSummary, WorkspaceAccessAnswer } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Say } from '../../parts/Say.tsx';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { Go } from '../../shell/Go.tsx';
import { useWorkspaces } from '../../state/places.ts';
import { signedInAs } from '../../state/session.ts';
import { peopleRows, separateRows } from '../accessRows.ts';
import { Frame } from '../Frame.tsx';
import { workspacePlaceOf } from '../grantPlace.ts';
import { People } from '../People.tsx';
import { Separate } from '../Separate.tsx';
import { useAccess } from '../useAccess.ts';
import { apartBelow, basesBelow } from './baseRows.ts';
import { Below } from './Below.tsx';
import { WorkspaceCheck } from './WorkspaceCheck.tsx';
import styles from './Below.module.css';

type Tab = 'people' | 'separate' | 'bases' | 'check';
const TABS: readonly (readonly [Tab, string])[] = [['people', t('People')], ['separate', t('Separate rights')], ['bases', t('Bases')], ['check', t('Check')]];
interface State { roles: RoleSummary[]; people: PeopleAnswer; answer: WorkspaceAccessAnswer }

async function load(workspaceId: Id<'workspace'>): Promise<State> {
  const params = { workspaceId };
  const [{ roles }, people, answer] = await Promise.all([call('listRoles'), call('peopleInWorkspace', { params }), call('listWorkspaceAccess', { params })]);
  return { roles, people, answer };
}

/** Who may do what in a whole workspace, and in which of its bases something else counts. */
export default function WorkspaceAccess({ workspaceId }: { workspaceId: Id<'workspace'> }) {
  const { data, isOld, error, reload } = useAccess(`access-${workspaceId}`, () => load(workspaceId)); // no text
  const name = useWorkspaces().data?.find(({ id }) => id === workspaceId)?.name ?? t('Workspace');
  const [tab, setTab] = useState<Tab>('people');
  if (error) return <Failed error={error} onRetry={reload} />;
  if (!data) return <Loading what={t('Loading access')} />;
  const { roles, people, answer } = data;
  // Rows of a base name their place by the base. Here all of them are on the workspace itself.
  const here = { name, tables: [] };
  const own = { roles: answer.roles.filter(({ scope }) => scope.level === 'workspace'), permissions: answer.permissions.filter(({ scope }) => scope.level === 'workspace') };
  const place = workspacePlaceOf(workspaceId, answer.bases.flatMap(({ id, name: base }) => (base === null ? [] : [{ id, name: base }])), (principal, scope) => apartBelow(answer, roles, people, principal, scope));
  const isAdmin = signedInAs()?.canManageUsers === true;
  const inBases = (words: ReactNode) => <button type="button" className={styles['inline']} onClick={() => { setTab('bases'); }}>{words}</button>;
  return (
    <Frame name={name} tabs={TABS} tab={tab} onTab={setTab} isOld={isOld} onRetry={reload}>
      {tab === 'people' && <People place={place} rows={peopleRows(own.roles, { ...answer, roles: [] }, roles, people, here).map((row) => ({ ...row, where: name, fromWorkspace: false }))}
        given={answer.roles} roles={roles} people={people} onChanged={reload}
        empty={t('No roles in this workspace')} note={<>
          <Say text="A role given here counts in every base of the workspace, unless somebody has another one there. <bases>See what is different in which base</bases>." bases={(words) => inBases(words)} />
          {isAdmin && <>{' '}<Say text="Groups and roles of your own are made in <admin>Users and settings</admin>." admin={(words) => <Go to={{ page: 'admin', section: 'groups' }}>{words}</Go>} /></>}
        </>} />}
      {tab === 'separate' && <Separate place={place} rows={separateRows(own.permissions, roles, people, here).map((row) => ({ ...row, where: name, fromWorkspace: false }))} roles={roles} people={people} mayInWorkspace onChanged={reload}
        empty={t('No separate rights')} notes={[t('Owners have these rights, and people with a role that includes them. A right given here counts in every base in which the person also has a role.')]} />}
      {tab === 'bases' && <Below place={place} bases={basesBelow(answer, roles, people)} people={people} onChanged={reload} />}
      {tab === 'check' && <WorkspaceCheck workspaceId={workspaceId} people={people} bases={answer.bases} />}
    </Frame>
  );
}
