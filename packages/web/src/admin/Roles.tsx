import { useState } from 'react';
import type { RoleSummary, ScopedPermission } from '@sharetable/shared';
import { locale, SCOPED_PERMISSIONS, t } from '@sharetable/shared';
import { FormError } from '../parts/FormError.tsx';
import { nameOfRole } from '../access/principals.ts';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { MenuButton } from '../parts/Menu.tsx';
import type { MenuItem } from '../parts/Menu.tsx';
import { TextField } from '../parts/TextField.tsx';
import { say } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useSubmit } from '../parts/useSubmit.ts';
import { PERMISSION_TEXTS } from './permissionTexts.ts';
import { Sure } from '../parts/Sure.tsx';
import styles from './Roles.module.css';

const number = new Intl.NumberFormat(locale());

/** The order and headings of the checkboxes in the editor. */
const PERMISSION_GROUPS: readonly { title: string; permissions: readonly ScopedPermission[] }[] = [
  { title: t('Records'), permissions: ['record.read', 'record.create', 'record.update', 'record.delete', 'comment.create'] },
  { title: t('Structure'), permissions: ['view.personal', 'view.manage', 'schema.manage', 'interface.edit', 'base.manage', 'access.manage'] },
  { title: t('Sharing and exports'), permissions: ['export', 'token.create', 'automation.edit', 'script.edit', 'mail.send', 'extension.edit', 'form.publishLink', 'interface.share'] },
];

/** As the access rules count: first where a role was given, and only then its rank. */
const RANK_HINT = `${t('From 1 to 99. When someone has several roles in the same place, the one with the highest rank counts.')} ${
  t('A role on a table replaces the one on its base, and a role on a base replaces the one on the workspace, also when its rank is lower.')}`;

/** All roles with what each may do. Built-in ones cannot be changed. */
export function Roles() {
  const loaded = useLoad<RoleSummary[]>('admin-roles', async () => (await call('listRoles')).roles);
  const data = loaded.state === 'ready' ? loaded.data : null;
  const [asking, setAsking] = useState<{ kind: 'new' } | { kind: 'edit'; role: RoleSummary } | { kind: 'remove'; role: RoleSummary } | null>(null);
  if (!data) return loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : <Loading />;
  const reload = loaded.reload;
  const close = (): void => { setAsking(null); };
  const items = (role: RoleSummary): readonly MenuItem[] => [
    { label: t('Edit'), icon: 'pencil', onSelect: () => { setAsking({ kind: 'edit', role }); } },
    { label: t('Remove'), icon: 'trash', danger: true, line: true, onSelect: () => { setAsking({ kind: 'remove', role }); } },
  ];
  return (
    <section className={styles['section']} aria-label={t('Roles')}>
      <header>
        <h2>{t('Roles')}</h2>
        <Button icon="plus" onClick={() => { setAsking({ kind: 'new' }); }}>{t('New role')}</Button>
      </header>
      {data.length === 0 && <Empty title={t('No roles')} />}
      <ul className={styles['list']}>
        {data.map((role) => (
          <li key={role.id}>
            <div>
              <p>
                <strong>{nameOfRole(role)}</strong>{' '}
                <span className={styles['small']}>{role.builtIn ? t('Built in') : t('Rank {rank}', { rank: number.format(role.rank) })}</span>
              </p>
              <p className={styles['small']}>{role.permissions.map((permission) => PERMISSION_TEXTS[permission].label).join(', ')}</p>
            </div>
            {!role.builtIn && <MenuButton label={t('More about {name}', { name: role.name })} items={items(role)} />}
          </li>
        ))}
      </ul>
      {asking?.kind === 'new' && <RoleDialog role={null} onClose={close} onSaved={reload} />}
      {asking?.kind === 'edit' && <RoleDialog role={asking.role} onClose={close} onSaved={reload} />}
      {asking?.kind === 'remove' && (
        <Sure title={t('Remove {name}?', { name: asking.role.name })} text={t('Removes the role from the list. It can be created again.')}
          onYes={() => call('removeRole', { params: { roleId: asking.role.id } }).then(() => {
            reload();
            say(t('{name} is removed.', { name: asking.role.name }));
          })} onClose={close} />
      )}
    </section>
  );
}

function RoleDialog({ role, onClose, onSaved }: { role: RoleSummary | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(role?.name ?? '');
  const [rank, setRank] = useState(role ? String(role.rank) : '');
  const [picked, setPicked] = useState<ReadonlySet<ScopedPermission>>(new Set(role?.permissions ?? []));
  const [wrong, setWrong] = useState<string | null>(null);
  const { busy, submit, error } = useSubmit(async () => {
    const asNumber = Number(rank);
    if (!Number.isInteger(asNumber) || asNumber < 1 || asNumber > 99) {
      setWrong(t('Rank must be a whole number from 1 to 99.'));
      return;
    }
    setWrong(null);
    const body = { name: name.trim(), rank: asNumber, permissions: [...SCOPED_PERMISSIONS].filter((permission) => picked.has(permission)) };
    if (role) await call('updateRole', { params: { roleId: role.id }, body });
    else await call('createRole', { body });
    onSaved();
    onClose();
  });
  const isOther = role !== null && (Number(rank) !== role.rank || picked.size !== role.permissions.length || role.permissions.some((one) => !picked.has(one)));
  const toggle = (permission: ScopedPermission, on: boolean): void => {
    setPicked((before) => { const next = new Set(before); if (on) next.add(permission); else next.delete(permission); return next; });
  };
  return (
    <Dialog title={role ? t('Edit role') : t('New role')} size="l" onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!name.trim()}>{role ? t('Save') : t('Create')}</Button></>}>
      <TextField label={t('Name')} required autoFocus maxLength={80} value={name} onChange={setName} />
      <TextField label={t('Rank')} type="number" min={1} max={99} required value={rank} onChange={setRank} error={wrong}
        hint={RANK_HINT} />
      {PERMISSION_GROUPS.map((group) => (
        <fieldset key={group.title} className={styles['choices']}>
          <legend>{group.title}</legend>
          {group.permissions.map((permission) => (
            <label key={permission} className={styles['permission']}>
              <input type="checkbox" checked={picked.has(permission)} onChange={(event) => { toggle(permission, event.target.checked); }} />
              <span><strong>{PERMISSION_TEXTS[permission].label}</strong><span className={styles['small']}>{PERMISSION_TEXTS[permission].text}</span></span>
            </label>
          ))}
        </fieldset>
      ))}
      {role && isOther && <p role="status" className={styles['small']}>{t('Everyone who loses a right by this will be signed out and has to sign in again. You stay signed in here.')}</p>}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
