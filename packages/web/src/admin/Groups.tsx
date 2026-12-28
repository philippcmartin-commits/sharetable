import { useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { GroupView, UserView } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { MenuButton } from '../parts/Menu.tsx';
import type { MenuItem } from '../parts/Menu.tsx';
import { NameDialog } from '../parts/NameDialog.tsx';
import { say } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { Sure } from '../parts/Sure.tsx';
import { Members } from './Members.tsx';
import { signOutText } from './signOutText.ts';
import styles from './Groups.module.css';

type Data = { groups: GroupView[]; users: UserView[] };
type Asking =
  | { kind: 'new' }
  | { kind: 'rename'; group: GroupView }
  | { kind: 'members'; group: GroupView }
  | { kind: 'remove'; group: GroupView };

/** Groups and their members. A group gives the same access to everyone in it. */
export function Groups() {
  const loaded = useLoad<Data>('admin-groups', async () => {
    const [groups, users] = await Promise.all([call('listGroups'), call('listUsers')]);
    return { groups: groups.groups, users: users.users };
  });
  const data = loaded.state === 'ready' ? loaded.data : null;
  const [asking, setAsking] = useState<Asking | null>(null);
  if (!data) return loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : <Loading />;
  const reload = loaded.reload;
  const close = (): void => { setAsking(null); };
  const items = (group: GroupView): readonly MenuItem[] => [
    { label: t('Rename'), icon: 'pencil', onSelect: () => { setAsking({ kind: 'rename', group }); } },
    { label: t('Members'), icon: 'people', onSelect: () => { setAsking({ kind: 'members', group }); } },
    { label: t('Remove'), icon: 'trash', danger: true, line: true, onSelect: () => { setAsking({ kind: 'remove', group }); } },
  ];
  return (
    <section className={styles['section']} aria-label={t('Groups')}>
      <header>
        <h2>{t('Groups')}</h2>
        <Button icon="plus" onClick={() => { setAsking({ kind: 'new' }); }}>{t('New group')}</Button>
      </header>
      {data.groups.length === 0 && <Empty title={t('No groups yet')}><p>{t('A group gives the same access to everyone in it.')}</p></Empty>}
      <ul className={styles['list']}>
        {data.groups.map((group) => (
          <li key={group.id}>
            <div><strong>{group.name}</strong><span className={styles['small']}>{tCount(group.userIds.length, '{count} member', '{count} members')}</span></div>
            <MenuButton label={t('More about {name}', { name: group.name })} items={items(group)} />
          </li>
        ))}
      </ul>
      {asking?.kind === 'new' && <NameDialog title={t('New group')} onSave={(name) => call('createGroup', { body: { name } }).then(reload)} onClose={close} />}
      {asking?.kind === 'rename' && (
        <NameDialog title={t('Rename group')} name={asking.group.name}
          onSave={(name) => call('updateGroup', { params: { groupId: asking.group.id }, body: { name } }).then(reload)} onClose={close} />
      )}
      {asking?.kind === 'members' && <Members group={asking.group} onClose={close} onSaved={reload} />}
      {asking?.kind === 'remove' && (
        <Sure title={t('Remove {name}?', { name: asking.group.name })} text={`${t('Everyone in it loses what the group gives them. This can\'t be undone.')} ${signOutText(data.users.filter(({ id }) => asking.group.userIds.includes(id)))}`}
          onYes={() => call('removeGroup', { params: { groupId: asking.group.id } }).then(() => {
            reload();
            say(t('{name} is removed.', { name: asking.group.name }));
          })} onClose={close} />
      )}
    </section>
  );
}
