import { useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { ExtensionList, ExtensionSummary, Id, WorkspaceSummary } from '@sharetable/shared';
import { addressOf, call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { Icon } from '../../parts/Icon.tsx';
import { Say } from '../../parts/Say.tsx';
import { Empty, Failed, Loading } from '../../parts/Loading.tsx';
import { MenuButton } from '../../parts/Menu.tsx';
import { download } from '../../parts/saveFile.ts';
import { Sure } from '../../parts/Sure.tsx';
import { say, tell } from '../../parts/Toasts.tsx';
import { When } from '../../parts/When.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import { Go } from '../../shell/Go.tsx';
import { goTo } from '../../state/place.ts';
import { NewExtension } from './dialogs/NewExtension.tsx';
import styles from './Workshop.module.css';

type Asking = 'new' | { remove: ExtensionSummary; usedIn: number };
/** For people who write extensions: all of them, also those that nobody can use yet. */
export function Written({ workspace }: { workspace: WorkspaceSummary }) {
  const params = { workspaceId: workspace.id };
  const loaded = useLoad(workspace.id, () => call('listExtensions', { params }));
  const [asking, setAsking] = useState<Asking | null>(null);
  const [isTrash, setTrash] = useState(false);
  const restore = async (id: Id<'extension'>): Promise<void> => { await call('restoreExtension', { params: { ...params, extensionId: id } }); loaded.reload(); };
  const remove = async ({ id, name }: ExtensionSummary): Promise<void> => {
    await call('removeExtension', { params: { ...params, extensionId: id } });
    loaded.reload();
    say(t('"{name}" is in the trash.', { name }), { action: { label: t('Undo'), run: () => { tell(restore(id)); } } });
  };
  const askRemove = async (one: ExtensionSummary): Promise<void> => {
    const { usedIn } = await call('readExtension', { params: { ...params, extensionId: one.id } });
    if (usedIn > 0) setAsking({ remove: one, usedIn }); else await remove(one);
  };
  if (!loaded.data) return loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : <Loading />;
  const { extensions, trash } = loaded.data;
  return (
    <div className={styles['page']}>
      <header>
        <h1>{t('Extensions of {name}', { name: workspace.name })}</h1>
        <Button look="quiet" aria-pressed={isTrash} onClick={() => { setTrash(!isTrash); }}>{t('Trash ({count})', { count: trash.length })}</Button>
        <Button look="main" icon="plus" onClick={() => { setAsking('new'); }}>{t('New extension')}</Button>
      </header>
      <p>{t('Screens of your own, written in code or by an AI. They run closed off from the internet, but they read and change what is chosen for them.')} <Go to={{ page: 'help', topic: 'extensions' }}>{t('How extensions work')}</Go></p>
      {isTrash ? <Trash items={trash} onRestore={(id) => { tell(restore(id)); }} /> : extensions.length === 0 ? <Empty title={t('No extensions yet')}><p>{t('Begin with an example, or let an AI write one.')}</p></Empty> : (
        <ul className={styles['list']}>
          {extensions.map((one) => (
            <li key={one.id}>
              <Go to={{ page: 'extensions', ...params, extensionId: one.id }} className={styles['open']}>
                <Icon name="code" /><span className={styles['about']}><strong>{one.name}</strong>
                  <small>{one.newest === null ? t('Not published yet') : one.hasChanges ? t('Version {version}, with changes that are not published', { version: String(one.newest) })
                    : t('Version {version}', { version: String(one.newest) })}
                    {' · '}{one.changedBy?.name ?? t('Somebody who is gone')}, <When at={one.changedAt} /></small>
                  {one.description && <span>{one.description}</span>}</span>
              </Go>
              <MenuButton label={t('More about {name}', { name: one.name })} items={[
                { label: t('Save as a file'), icon: 'download', onSelect: () => { download(addressOf('saveExtensionFile', { ...params, extensionId: one.id })); } },
                { label: t('Move to trash'), icon: 'trash', danger: true, line: true, onSelect: () => { tell(askRemove(one)); } },
              ]} />
            </li>
          ))}
        </ul>
      )}
      {asking === 'new' && <NewExtension workspaceId={workspace.id} onClose={() => { setAsking(null); }} onMade={({ id }) => { goTo({ page: 'extensions', ...params, extensionId: id }); }} />}
      {asking !== null && asking !== 'new' && <Sure title={t('Move “{name}” to the trash?', { name: asking.remove.name })} button={t('Move to trash')} onClose={() => { setAsking(null); }} onYes={() => remove(asking.remove)}
        text={tCount(asking.usedIn, 'It is used in one place. That stays empty until the extension comes back.', 'It is used in {count} places. They stay empty until the extension comes back.')} />}
    </div>
  );
}
const Trash = ({ items, onRestore }: { items: ExtensionList['trash']; onRestore: (id: Id<'extension'>) => void }) => (items.length === 0 ? <Empty title={t('Nothing in the trash')} /> : (
  <ul className={styles['list']}>{items.map(({ id, name, deletedAt }) => (
    <li key={id}><div className={styles['about']}><strong>{name}</strong><small><Say text="Deleted {when}|some time ago" when={<When at={deletedAt} />} /></small></div>
      <Button aria-label={t('Restore {name}', { name })} onClick={() => { onRestore(id); }}>{t('Restore')}</Button></li>
  ))}</ul>
));
