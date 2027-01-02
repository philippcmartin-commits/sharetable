import { useState } from 'react';
import { t } from '@toastable/shared';
import type { GroupView, InviteView, UserView } from '@toastable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { MenuButton } from '../parts/Menu.tsx';
import type { MenuItem } from '../parts/Menu.tsx';
import { NameDialog } from '../parts/NameDialog.tsx';
import { TextField } from '../parts/TextField.tsx';
import { say, tell } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { signedInAs } from '../state/session.ts';
import { InviteDialog, Invites } from './Invites.tsx';
import { LinkDialog } from './LinkDialog.tsx';
import type { MadeLink } from './LinkDialog.tsx';
import { NewPasswordDialog, newPasswordLink } from './NewPasswordDialog.tsx';
import { Sessions } from './Sessions.tsx';
import { signOutText } from './signOutText.ts';
import { Sure } from '../parts/Sure.tsx';
import styles from './Users.module.css';

type Data = { users: UserView[]; groups: GroupView[]; invites: InviteView[]; canMail: boolean; canJoin: boolean };
type Asking =
  | { kind: 'invite' }
  | { kind: 'rename'; user: UserView }
  | { kind: 'sessions'; user: UserView }
  | { kind: 'newPassword'; user: UserView }
  | { kind: 'secondFactor'; user: UserView }
  | { kind: 'remove'; user: UserView };

/** Everyone who may use this installation: search, invites, and what to do with each person. */
export function Users() {
  const loaded = useLoad<Data>('admin-users', async () => {
    const [users, groups, invites] = await Promise.all([call('listUsers'), call('listGroups'), call('listInvites')]);
    return { users: users.users, groups: groups.groups, invites: invites.invites, canMail: invites.canMail, canJoin: invites.canJoin };
  });
  const data = loaded.state === 'ready' ? loaded.data : null;
  const [search, setSearch] = useState('');
  const [asking, setAsking] = useState<Asking | null>(null);
  const [link, setLink] = useState<MadeLink | null>(null);
  if (!data) return loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : <Loading />;
  const reload = loaded.reload;
  const close = (): void => { setAsking(null); };
  const hit = (user: UserView): boolean => `${user.name} ${user.email}`.toLowerCase().includes(search.trim().toLowerCase());
  const groupsOf = (user: UserView): string =>
    user.groupIds.map((id) => data.groups.find((group) => group.id === id)?.name ?? '').filter(Boolean).join(', ');
  const suspend = (user: UserView): void => {
    const suspended = user.status !== 'suspended';
    tell(call('updateUser', { params: { userId: user.id }, body: { suspended } }).then(() => {
      reload();
      say(suspended ? t('{name} is suspended.', { name: user.name }) : t('{name} can sign in again.', { name: user.name }));
    }));
  };
  const resetLink = (user: UserView): void => {
    if (data.canMail) setAsking({ kind: 'newPassword', user }); else tell(newPasswordLink(user, false).then(setLink));
  };
  const items = (user: UserView): readonly MenuItem[] => [
    { label: t('Rename'), icon: 'pencil', onSelect: () => { setAsking({ kind: 'rename', user }); } },
    { label: user.status === 'suspended' ? t('Let in again') : t('Suspend'), icon: 'lock', onSelect: () => { suspend(user); } },
    { label: t('New password link'), icon: 'link', onSelect: () => { resetLink(user); } },
    ...(user.secondFactor ? [{ label: t('Remove second factor'), icon: 'lock', onSelect: () => { setAsking({ kind: 'secondFactor', user }); } } as const] : []),
    { label: t('Open sessions'), icon: 'clock', onSelect: () => { setAsking({ kind: 'sessions', user }); } },
    { label: t('Remove'), icon: 'trash', danger: true, line: true, onSelect: () => { setAsking({ kind: 'remove', user }); } },
  ];
  return (
    <section className={styles['section']} aria-label={t('Users')}>
      <header>
        <h2>{t('Users')}</h2>
        <Button icon="mail" onClick={() => { setAsking({ kind: 'invite' }); }}>{t('Invite someone')}</Button>
      </header>
      <div className={styles['search']}>
        <TextField label={t('Search')} placeholder={t('Name or email')} value={search} onChange={setSearch} />
      </div>
      {data.users.length === 0 && <Empty title={t('Nobody has an account yet')}><p>{t('Invite the first person.')}</p></Empty>}
      {data.users.length > 0 && (
        <div className={styles['tableWrap']}>
          <table className={styles['table']}>
            <thead>
              <tr>
                <th scope="col">{t('Name')}</th>
                <th scope="col">{t('Email')}</th>
                <th scope="col">{t('Groups')}</th>
                <th scope="col">{t('Second factor')}</th>
                <th scope="col">{t('Status')}</th>
                <th scope="col">{t('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {data.users.filter(hit).map((user) => (
                <tr key={user.id}>
                  <td>{user.name}</td>
                  <td>{user.email}</td>
                  <td>{groupsOf(user) || t('None|groups')}</td>
                  <td>{user.secondFactor ? t('On') : t('Off')}</td>
                  <td data-status={user.status}>{user.status === 'suspended' ? t('Suspended') : user.waits ? t('Waits for a password') : t('Active')}</td>
                  <td><MenuButton label={t('More about {name}', { name: user.name })} items={items(user)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Invites invites={data.invites} groups={data.groups} canMail={data.canMail} onChanged={reload} onMade={(made) => { setLink(made); reload(); }} />
      {asking?.kind === 'invite' && <InviteDialog groups={data.groups} canMail={data.canMail} canJoin={data.canJoin} onClose={close} onMade={(made) => { close(); setLink(made); reload(); }} />}
      {asking?.kind === 'rename' && (
        <NameDialog title={t('Rename')} name={asking.user.name}
          onSave={(name) => call('updateUser', { params: { userId: asking.user.id }, body: { name } }).then(reload)} onClose={close} />
      )}
      {asking?.kind === 'newPassword' && <NewPasswordDialog user={asking.user} onClose={close} onMade={(made) => { close(); setLink(made); }} />}
      {asking?.kind === 'sessions' && <Sessions user={asking.user} onClose={close} />}
      {asking?.kind === 'secondFactor' && (
        <Sure title={t('Remove the second factor of {name}?', { name: asking.user.name })}
          text={`${t('From then on the password alone is enough to sign in, until a new authenticator app is set up.')} ${
            asking.user.id === signedInAs()?.user.id ? t('You will be signed out everywhere, also here.') : signOutText([asking.user])}`}
          onYes={() => call('removeSecondFactor', { params: { userId: asking.user.id } }).then(() => {
            reload();
            say(t('The second factor of {name} is removed.', { name: asking.user.name }));
          })} onClose={close} />
      )}
      {asking?.kind === 'remove' && (
        <Sure title={t('Remove {name}?', { name: asking.user.name })} text={t('Their records stay, their access ends now. This can\'t be undone.')}
          onYes={() => call('removeUser', { params: { userId: asking.user.id } }).then(() => {
            reload();
            say(t('{name} is removed.', { name: asking.user.name }));
          })} onClose={close} />
      )}
      {link && <LinkDialog {...link} onClose={() => { setLink(null); /* By now the mail has gone out, or not. */ reload(); }} />}
    </section>
  );
}
