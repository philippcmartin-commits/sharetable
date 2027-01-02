import { lazy, Suspense, useState } from 'react';
import { t } from '@toastable/shared';
import type { Id, WorkspaceSummary } from '@toastable/shared';
import { call } from '../api/call.ts';
import { LastOpened } from '../jump/LastOpened.tsx';
import { BaseMark } from '../looks/BaseMark.tsx';
import { Button } from '../parts/Button.tsx';
import { Icon } from '../parts/Icon.tsx';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { MenuButton } from '../parts/Menu.tsx';
import { NameDialog } from '../parts/NameDialog.tsx';
import { say, tell } from '../parts/Toasts.tsx';
import { basePlace, goTo } from '../state/place.ts';
import { loadWorkspaces, useWorkspaces } from '../state/places.ts';
import { signedInAs } from '../state/session.ts';
import PlacesTrash from '../trash/PlacesTrash.tsx';
import { Go } from './Go.tsx';
import { Landing } from './Landing.tsx';
import { isOutside, onlyBase } from './outside.ts';
import { SharedInterfaces } from './SharedInterfaces.tsx';
import styles from './Home.module.css';

const DuplicateBase = lazy(() => import('../structure/DuplicateBase.tsx'));
type Asking = { kind: 'workspace' } | { kind: 'renameWorkspace' | 'base'; workspace: WorkspaceSummary } | { kind: 'renameBase' | 'duplicateBase'; base: { id: Id<'base'>; name: string } };

/** All workspaces with their bases. */
export function Home() {
  const { data, error } = useWorkspaces();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const mayCreate = signedInAs()?.canManageUsers === true;
  const emptyText = mayCreate ? t('A workspace holds bases for one team or topic. Create the first one.') : t('Nobody has shared anything with you so far. Ask an admin for access.');
  if (!data) return error ? <Failed error={error} onRetry={() => { void loadWorkspaces(); }} /> : <Loading />;
  // Somebody who only has interfaces doesn't need to know what a workspace is.
  const isGuest = !mayCreate && isOutside(data);
  const only = isGuest ? onlyBase(data) : null;
  const hasOverview = !signedInAs()?.viewingAs && (signedInAs()?.canManageSettings === true || data.some(manages));
  const all = (
    <div className={styles['home']}>
      <header>
        <h1>{isGuest ? t('Shared with you') : t('Workspaces')}</h1>
        <div className={styles['actions']}>
          {hasOverview && <Go to={{ page: 'overview', workspaceId: null }} className={styles['link']}>{t('Overview')}</Go>}
          {!isGuest && <Button look="quiet" onClick={() => { setTrashOpen(true); }}>{t('Trash')}</Button>}
          {mayCreate && <Button icon="plus" onClick={() => { setAsking({ kind: 'workspace' }); }}>{t('New workspace')}</Button>}
        </div>
      </header>
      {data.length === 0 && <Empty title={t('Nothing here yet')}><p>{emptyText}</p></Empty>}
      {!isGuest && data.flatMap(({ bases }) => bases).length > 1 && <LastOpened workspaces={data} />}
      {data.map((workspace) => <Workspace key={workspace.id} workspace={workspace} ask={setAsking} />)}
      {asking && <Ask asking={asking} onClose={() => { setAsking(null); }} />}
      {trashOpen && <PlacesTrash onClose={() => { setTrashOpen(false); }} />}
    </div>
  );
  return only ? <Landing baseId={only}>{all}</Landing> : all;
}
/** The person sees everything in at least one of its bases, or could change the rules so that they do. */
const manages = ({ bases }: WorkspaceSummary): boolean => bases.some((base) => base.manages);
function Workspace({ workspace, ask }: { workspace: WorkspaceSummary; ask: (asking: Asking) => void }) {
  const may = (permission: WorkspaceSummary['permissions'][number]) => workspace.permissions.includes(permission);
  const baseItems = (base: WorkspaceSummary['bases'][number]) => [
    ...(may('base.manage') ? [{ label: t('Rename'), icon: 'pencil', onSelect: () => { ask({ kind: 'renameBase', base }); } } as const] : []),
    // Whether really nothing in it is hidden from the person, the server says.
    ...(may('base.manage') && base.manages && !signedInAs()?.viewingAs ? [{ label: t('Duplicate base'), icon: 'copy', onSelect: () => { ask({ kind: 'duplicateBase', base }); } } as const] : []),
    ...(may('access.manage') ? [{ label: t('Move to trash'), icon: 'trash', danger: true, line: true, onSelect: () => { trash(base); } } as const] : []),
  ];
  const isOpen = workspace.bases.some(({ onlyInterfaces }) => !onlyInterfaces);
  return (
    <section className={styles['workspace']} aria-label={workspace.name || t('Shared with you')}>
      {workspace.name && <header>
        <h2>{workspace.name}</h2>
        <MenuButton label={t('More about {name}', { name: workspace.name })} items={[
          ...(may('base.manage') ? [{ label: t('Rename'), icon: 'pencil', onSelect: () => { ask({ kind: 'renameWorkspace', workspace }); } } as const] : []),
          ...(may('access.manage') && !signedInAs()?.viewingAs ? [{ label: t('Access'), icon: 'people', onSelect: () => { goTo({ page: 'workspaceAccess', workspaceId: workspace.id }); } } as const] : []),
          ...(manages(workspace) && !signedInAs()?.viewingAs ? [{ label: t('Overview'), icon: 'number', onSelect: () => { goTo({ page: 'overview', workspaceId: workspace.id }); } } as const] : []),
          ...(isOpen || may('extension.edit') ? [{ label: t('Extensions'), icon: 'code', onSelect: () => { goTo({ page: 'extensions', workspaceId: workspace.id, extensionId: null }); } } as const] : []),
          ...(may('access.manage') ? [{ label: t('Move to trash'), icon: 'trash', danger: true, line: true, onSelect: () => { trash(workspace); } } as const] : []),
        ]} />
      </header>}
      {(isOpen || may('base.manage')) && <ul>
        {workspace.bases.filter(({ onlyInterfaces }) => !onlyInterfaces).map((base) => (
          <li key={base.id}><Go to={basePlace(base.id)}><BaseMark base={base} /><span>{base.name}</span></Go><MenuButton label={t('More about {name}', { name: base.name })} items={baseItems(base)} /></li>
        ))}
        {may('base.manage') && <li><button type="button" onClick={() => { ask({ kind: 'base', workspace }); }}><Icon name="plus" /><span>{t('New base')}</span></button></li>}
        {may('base.manage') && !signedInAs()?.viewingAs && <li className={styles['more']}><Go to={{ page: 'movingIn', workspaceId: workspace.id, from: null }}><Icon name="upload" /><span>{t('Move a base here')}</span></Go></li>}
      </ul>}
      {workspace.bases.filter(({ onlyInterfaces }) => onlyInterfaces).map((base) => <SharedInterfaces key={base.id} base={base} hasTitle={workspace.name !== ''} />)}
    </section>
  );
}
function trash(place: { id: Id<'workspace'> | Id<'base'>; name: string }): void {
  const { id, name } = place;
  const isBase = (one: string): one is Id<'base'> => one.startsWith('app');
  tell((isBase(id) ? call('removeBase', { params: { baseId: id } }) : call('removeWorkspace', { params: { workspaceId: id } })).then(async () => {
    await loadWorkspaces();
    say(t('"{name}" is in the trash.', { name }), { action: { label: t('Undo'), run: () => { tell(call('restorePlace', { body: { id } }).then(loadWorkspaces)); } } });
  }));
}
function Ask({ asking, onClose }: { asking: Asking; onClose: () => void }) {
  if (asking.kind === 'duplicateBase') return <Suspense><DuplicateBase base={asking.base} onClose={onClose} /></Suspense>;
  const save = async (name: string): Promise<void> => {
    if (asking.kind === 'workspace') await call('createWorkspace', { body: { name } });
    if (asking.kind === 'renameWorkspace') await call('updateWorkspace', { params: { workspaceId: asking.workspace.id }, body: { name } });
    if (asking.kind === 'renameBase') await call('updateBase', { params: { baseId: asking.base.id }, body: { name } });
    if (asking.kind === 'base') {
      const { timeZone } = new Intl.DateTimeFormat().resolvedOptions();
      const { id } = await call('createBase', { params: { workspaceId: asking.workspace.id }, body: { name, timeZone } });
      goTo(basePlace(id));
    }
    await loadWorkspaces();
  };
  const title = { workspace: t('New workspace'), base: t('New base'), renameWorkspace: t('Rename workspace'), renameBase: t('Rename base') }[asking.kind];
  const old = asking.kind === 'renameWorkspace' ? asking.workspace.name : asking.kind === 'renameBase' ? asking.base.name : '';
  return <NameDialog title={title} name={old} onSave={save} onClose={onClose} />;
}
