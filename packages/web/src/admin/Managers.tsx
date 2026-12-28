import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { GroupView, Id, InstallationGrantEntry, InstallationPermission, UserView } from '@sharetable/shared';
import { FormError } from '../parts/FormError.tsx';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Labelled } from '../parts/TextField.tsx';
import { Sure } from '../parts/Sure.tsx';
import { say } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useSubmit } from '../parts/useSubmit.ts';
import { PERMISSION_TEXTS } from './permissionTexts.ts';
import { signOutText } from './signOutText.ts';
import styles from './Managers.module.css';

type Data = { grants: InstallationGrantEntry[]; users: UserView[]; groups: GroupView[] };

/** Who has to sign in again when this user, or everyone in this group, gets or loses a right. */
function concernedBy(id: string, users: UserView[], groups: GroupView[]): UserView[] {
  const members: readonly string[] = groups.find((group) => group.id === id)?.userIds ?? [id];
  return users.filter((user) => members.includes(user.id));
}
/** Who may manage users and who may manage settings. */
export function Managers() {
  const loaded = useLoad<Data>('admin-managers', async () => {
    const [grants, users, groups] = await Promise.all([call('listInstallationGrants'), call('listUsers'), call('listGroups')]);
    return { grants: grants.permissions, users: users.users, groups: groups.groups };
  });
  const data = loaded.state === 'ready' ? loaded.data : null;
  const [granting, setGranting] = useState<InstallationPermission | null>(null);
  if (!data) return loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : <Loading />;
  const reload = loaded.reload;
  const of = (permission: InstallationPermission): InstallationGrantEntry[] => data.grants.filter((grant) => grant.permission === permission);
  return (
    <section className={styles['section']} aria-label={t('Managers')}>
      <header><h2>{t('Managers')}</h2></header>
      <div className={styles['columns']}>
        <GrantList permission="users.manage" grants={of('users.manage')} users={data.users} groups={data.groups} onAdd={setGranting} onSaved={reload} />
        <GrantList permission="settings.manage" grants={of('settings.manage')} users={data.users} groups={data.groups} onAdd={setGranting} onSaved={reload} />
      </div>
      {granting && (
        <GrantDialog permission={granting} users={data.users} groups={data.groups}
          taken={new Set(of(granting).map((grant) => grant.principal.id))}
          onClose={() => { setGranting(null); }} onSaved={reload} />
      )}
    </section>
  );
}

function GrantList({ permission, grants, users, groups, onAdd, onSaved }: {
  permission: InstallationPermission; grants: InstallationGrantEntry[]; users: UserView[]; groups: GroupView[];
  onAdd: (permission: InstallationPermission) => void; onSaved: () => void;
}) {
  const nameOf = (grant: InstallationGrantEntry): string => {
    const { principal } = grant;
    return principal.type === 'user'
      ? users.find((user) => user.id === principal.id)?.name ?? t('A removed user')
      : groups.find((group) => group.id === principal.id)?.name ?? t('A removed group');
  };
  const [taking, setTaking] = useState<InstallationGrantEntry | null>(null);
  const text = PERMISSION_TEXTS[permission];
  return (
    <section className={styles['part']} aria-label={text.label}>
      <h3>{text.label}</h3>
      <p className={styles['small']}>{text.text}</p>
      <ul className={styles['list']}>
        {grants.map((grant) => (
          <li key={grant.id}>
            <span>{nameOf(grant)} <span className={styles['small']}>{grant.principal.type === 'user' ? t('User') : t('Group')}</span></span>
            <Button look="quiet" icon="cross" aria-label={t('Take "{right}" away from {who}', { right: text.label, who: nameOf(grant) })} onClick={() => { setTaking(grant); }}>{t('Take away')}</Button>
          </li>
        ))}
        {grants.length === 0 && <li className={styles['small']}>{t('Nobody yet.')}</li>}
      </ul>
      <Button icon="plus" onClick={() => { onAdd(permission); }}>{t('Add')}</Button>
      {taking && (
        <Sure title={t('Take this right away from {who}?', { who: nameOf(taking) })} button={t('Take away')}
          text={`${t('{who} loses "{right}".', { who: nameOf(taking), right: text.label })} ${signOutText(concernedBy(taking.principal.id, users, groups))}`}
          onYes={() => call('revokeInstallation', { params: { grantId: taking.id } }).then(() => {
            onSaved();
            say(t('{who} no longer has this right.', { who: nameOf(taking) }));
          })} onClose={() => { setTaking(null); }} />
      )}
    </section>
  );
}

function GrantDialog({ permission, users, groups, taken, onClose, onSaved }: {
  permission: InstallationPermission; users: UserView[]; groups: GroupView[]; taken: ReadonlySet<string>; onClose: () => void; onSaved: () => void;
}) {
  const [chosen, setChosen] = useState('');
  const { busy, submit, error } = useSubmit(async () => {
    const [type, id] = chosen.split(':', 2) as [string, string];
    const principal = type === 'user'
      ? { type: 'user' as const, id: id as Id<'user'> }
      : { type: 'group' as const, id: id as Id<'group'> };
    await call('grantInstallation', { body: { principal, permission } });
    onSaved();
    onClose();
  });
  const signedOut = signOutText(concernedBy(chosen.split(':')[1] ?? '', users, groups));
  const options = (type: 'user' | 'group'): { id: string; name: string }[] =>
    (type === 'user' ? users : groups).filter((one) => !taken.has(one.id));
  return (
    <Dialog title={permission === 'users.manage' ? t('Let someone manage users') : t('Let someone manage settings')} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={chosen === ''}>{t('Give it')}</Button></>}>
      <Labelled label={t('Who')} hint={PERMISSION_TEXTS[permission].text}>
        {({ id, 'aria-describedby': describedBy }) => (
          <select id={id} aria-describedby={describedBy} className={styles['select']} autoFocus required
            value={chosen} onChange={(event) => { setChosen(event.target.value); }}>
            <option value="">{t('Choose someone')}</option>
            <optgroup label={t('Users')}>{options('user').map((one) => <option key={one.id} value={`user:${one.id}`}>{one.name}</option>)}</optgroup>
            <optgroup label={t('Groups')}>{options('group').map((one) => <option key={one.id} value={`group:${one.id}`}>{one.name}</option>)}</optgroup>
          </select>
        )}
      </Labelled>
      {signedOut && <p className={styles['small']}>{signedOut}</p>}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
