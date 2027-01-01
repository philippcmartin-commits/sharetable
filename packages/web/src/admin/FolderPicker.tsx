import { useRef, useState } from 'react';
import { t } from '@toastable/shared';
import type { FolderList, FolderPlace } from '@toastable/shared';
import { call } from '../api/call.ts';
import { sizeText } from '../files/fileKinds.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Icon } from '../parts/Icon.tsx';
import { Loading } from '../parts/Loading.tsx';
import { TextField } from '../parts/TextField.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import styles from './FolderPicker.module.css';

/** The folders of the computer that Toastable runs on, which may be another one than that of the person. `begin`: the disks, as the server has sent them. */
export function FolderPicker({ begin, onChoose, onClose }: { begin: FolderList; onChoose: (path: string) => Promise<void>; onClose: () => void }) {
  const [list, setList] = useState(begin);
  const [name, setName] = useState<string | null>(null);
  const wanted = useRef<string | null>(null);
  const going = useSubmit(async () => { setList(await call('listFolders', { body: { path: wanted.current } })); setName(null); });
  const making = useSubmit(async () => { if (list.path === null || !name?.trim()) return; setList(await call('makeFolder', { body: { path: list.path, name: name.trim() } })); setName(null); });
  const choosing = useSubmit(async () => { if (list.path === null) return; await onChoose(list.path); onClose(); });
  const go = (path: string | null): void => { wanted.current = path; going.submit(); };
  const isBusy = going.busy || making.busy || choosing.busy;
  return (
    <Dialog title={t('Choose a folder')} onClose={onClose} onSubmit={name === null ? choosing.submit : making.submit} actions={<>
      <Button onClick={onClose}>{t('Cancel')}</Button>
      <Button look="main" type={name === null ? 'submit' : 'button'} busy={choosing.busy} disabled={list.path === null || isBusy} onClick={name === null ? undefined : choosing.submit}>{t('Use this folder')}</Button>
    </>}>
      <p className={styles['where']} role="status">{list.path === null ? t('On the computer that Toastable runs on') : <code>{list.path}</code>}</p>
      <div className={styles['tools']}>
        {list.path !== null && <Button disabled={isBusy} onClick={() => { go(list.above); }}>{list.above === null ? t('All disks') : t('Up')}</Button>}
        {list.path !== null && name === null && <Button disabled={isBusy} onClick={() => { setName(''); }}>{t('New folder')}</Button>}
      </div>
      {name !== null && (
        <div className={styles['new']}>
          <TextField label={t('Name of the new folder')} value={name} onChange={setName} autoComplete="off" spellCheck={false} autoFocus error={making.errorAt('name')} />
          <Button type="submit" busy={making.busy} disabled={name.trim() === ''}>{t('Create')}</Button>
        </div>
      )}
      <FormError>{going.error ?? making.error ?? choosing.error ?? choosing.errorAt('folders')}</FormError>
      {going.busy ? <Loading /> : list.folders.length === 0 ? <p className={styles['small']}>{t('There is no folder in here.')}</p> : (
        <ul className={styles['list']} aria-label={t('Folders')}>{list.folders.map((one) => <li key={`${one.kind} ${one.path}`}><Place one={one} disabled={isBusy} onOpen={() => { go(one.path); }} /></li>)}</ul>
      )}
      {list.hasMore && <p className={styles['small']}>{t('There are more. Type the path if yours is not in the list.')}</p>}
    </Dialog>
  );
}
function Place({ one: { name, kind, freeBytes, hasData }, disabled, onOpen }: { one: FolderPlace; disabled: boolean; onOpen: () => void }) {
  const about = [kind === 'disk' && freeBytes !== null && t('{size} free', { size: sizeText(freeBytes) }), kind === 'disk' && hasData && t('your tables are on this disk')].filter(Boolean).join(', ');
  return (
    <button type="button" className={styles['place']} disabled={disabled} onClick={onOpen}>
      <Icon name="folder" /><span>{kind === 'home' ? t('Personal folder “{name}”', { name }) : kind === 'disk' ? t('Disk {name}', { name }) : name}</span>{about && <small>{about}</small>}
    </button>
  );
}
