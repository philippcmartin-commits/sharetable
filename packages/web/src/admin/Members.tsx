import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { GroupView, Id, UserView } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { TextField } from '../parts/TextField.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useSubmit } from '../parts/useSubmit.ts';
import { memberChanges } from './memberChanges.ts';
import { signOutText } from './signOutText.ts';
import styles from './Groups.module.css';

interface Data { group: GroupView | null; users: UserView[] }
/** Who is in a group. Fetched when it opens, because the list behind it can be old. */
export function Members({ group, onClose, onSaved }: { group: GroupView; onClose: () => void; onSaved: () => void }) {
  const loaded = useLoad<Data>(`admin-members-${group.id}`, async () => {
    const [{ groups }, { users }] = await Promise.all([call('listGroups'), call('listUsers')]);
    return { group: groups.find(({ id }) => id === group.id) ?? null, users };
  });
  const title = t('Members of {name}', { name: loaded.data?.group?.name ?? group.name });
  if (loaded.data?.group) return <MembersForm key="form" title={title} group={loaded.data.group} users={loaded.data.users} onClose={onClose} onSaved={onSaved} />;
  return (
    <Dialog key="wait" title={title} size="l" onClose={onClose}>
      {loaded.state === 'loading' && <Loading />}
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
      {loaded.state === 'ready' && <p>{t('Somebody else has removed this group.')}</p>}
    </Dialog>
  );
}
function MembersForm({ title, group, users, onClose, onSaved }: { title: string; group: GroupView; users: UserView[]; onClose: () => void; onSaved: () => void }) {
  const [picked, setPicked] = useState<ReadonlySet<Id<'user'>>>(new Set(group.userIds));
  const [search, setSearch] = useState('');
  const { add, remove } = memberChanges(group.userIds, picked);
  const { busy, submit, error } = useSubmit(async () => {
    if (add.length + remove.length > 0) {
      await call('updateGroup', { params: { groupId: group.id }, body: { add, remove } });
      onSaved();
    }
    onClose();
  });
  const toggle = (id: Id<'user'>, on: boolean): void => {
    setPicked((before) => { const next = new Set(before); if (on) next.add(id); else next.delete(id); return next; });
  };
  const hit = (user: UserView): boolean => `${user.name} ${user.email}`.toLowerCase().includes(search.trim().toLowerCase());
  const found = users.filter(hit);
  const signedOut = signOutText(users.filter(({ id }) => add.includes(id) || remove.includes(id)));
  return (
    <Dialog title={title} size="l" onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy}>{t('Save')}</Button></>}>
      <TextField label={t('Search')} placeholder={t('Name or email')} value={search} onChange={setSearch} />
      <fieldset className={styles['choices']}>
        <legend>{t('Members')}</legend>
        {found.map((user) => (
          <label key={user.id}>
            <input type="checkbox" checked={picked.has(user.id)} onChange={(event) => { toggle(user.id, event.target.checked); }} />
            <span>{user.name}<span className={styles['small']}> {user.email}</span></span>
          </label>
        ))}
        {found.length === 0 && <p className={styles['small']}>{t('Nobody matches.')}</p>}
      </fieldset>
      {signedOut && <p role="status" className={styles['small']}>{signedOut}</p>}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
