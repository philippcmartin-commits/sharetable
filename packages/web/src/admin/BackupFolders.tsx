import { useState } from 'react';
import { t, tCount } from '@toastable/shared';
import type { BackupFolder, FolderList } from '@toastable/shared';
import { messageOf } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { sizeText } from '../files/fileKinds.ts';
import { Button, IconButton } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Say } from '../parts/Say.tsx';
import { TextField } from '../parts/TextField.tsx';
import { say } from '../parts/Toasts.tsx';
import { When } from '../parts/When.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { FolderPicker } from './FolderPicker.tsx';
import { PROBLEMS, missingText } from './backupTexts.ts';
import styles from './Backups.module.css';

const MOST = 5;

/** Where copies go. A change is saved at once, because the server has to look at the folder anyway. */
export function BackupFolders({ folders, onChange }: { folders: readonly BackupFolder[]; onChange: (paths: string[]) => Promise<void> }) {
  const [path, setPath] = useState('');
  const paths = folders.map((folder) => folder.path);
  // "Copy as path" in Windows puts quotes around it.
  const wanted = path.trim().replace(/^"(.*)"$/, '$1').trim();
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    if (wanted === '') return;
    await onChange([...paths, wanted]);
    setPath('');
  });
  const [begin, setBegin] = useState<FolderList | null>(null);
  const looking = useSubmit(async () => { setBegin(await call('listFolders', { body: { path: null } })); });
  const remove = (gone: string): void => {
    const failed = (reason: unknown): void => { say(messageOf(reason), { bad: true }); };
    onChange(paths.filter((one) => one !== gone)).then(() => {
      say(t('No more backups go into this folder. Those that are there stay.'), { action: { label: t('Undo'), run: () => { onChange(paths).catch(failed); } } });
    }, failed);
  };
  return (
    <section className={styles['group']} aria-label={t('Folders')}>
      <h3>{t('Folders')}</h3>
      {folders.length === 0 && <p>{t('No backups are made yet. Choose a folder, best on another disk: one that is on the same disk is lost together with it.')}</p>}
      {folders.length > 0 && <ul className={styles['folders']}>{folders.map((folder) => <Folder key={folder.path} folder={folder} onRemove={() => { remove(folder.path); }} />)}</ul>}
      {folders.length < MOST && (
        <form className={styles['add']} noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
          <TextField label={folders.length === 0 ? t('Folder') : t('Another folder')} value={path} onChange={setPath} autoComplete="off" spellCheck={false}
            hint={t('The whole path on the computer that Toastable runs on, for example E:\\Backups. Or choose it below.')} error={errorAt('folders')} />
          <div className={styles['actions']}>
            <Button look={wanted === '' ? 'main' : 'plain'} busy={looking.busy} onClick={looking.submit}>{t('Choose a folder …')}</Button>
            <Button type="submit" busy={busy} disabled={wanted === ''}>{t('Add')}</Button>
          </div>
          <FormError>{error ?? looking.error}</FormError>
        </form>
      )}
      {begin && <FolderPicker begin={begin} onChoose={(chosen) => onChange([...paths, chosen])} onClose={() => { setBegin(null); }} />}
    </section>
  );
}

function Folder({ folder, onRemove }: { folder: BackupFolder; onRemove: () => void }) {
  const { path, lastGood, copies, damagedCopies, filesMissing, problem, freeBytes, openElsewhere } = folder;
  return (
    <li>
      <div className={styles['folder']}>
        <code>{path}</code>
        <p className={styles['small']}>
          {!lastGood ? t('No backup yet') : (
            <>
              {lastGood.encrypted ? <Say text="Last good backup {when}, {size}, with a password." when={<When at={lastGood.at} />} size={sizeText(lastGood.bytes)} />
                : <Say text="Last good backup {when}, {size}." when={<When at={lastGood.at} />} size={sizeText(lastGood.bytes)} />}
              {' '}{tCount(copies, '{count} copy there', '{count} copies there')}
            </>
          )}
          {freeBytes !== null && `. ${t('{size} free', { size: sizeText(freeBytes) })}`}
        </p>
        {problem && <p className={styles['bad']}>{PROBLEMS[problem.reason]} <span><Say text="Since {when}." when={<When at={problem.since} isSince />} /></span></p>}
        {damagedCopies > 0 && <p className={styles['bad']}>{tCount(damagedCopies, 'One copy is damaged and can\'t be restored completely.', '{count} copies are damaged and can\'t be restored completely.')}</p>}
        {filesMissing > 0 && <p className={styles['bad']}>{missingText(filesMissing)}</p>}
        {openElsewhere && <p className={styles['bad']}>{t('Whoever has this disk can read the backups on it. Set a password below.')}{lastGood?.encrypted ? ` ${t('Older ones without a password go by themselves.')}` : ''}</p>}
      </div>
      <IconButton icon="trash" label={t('Stop using {name}', { name: path })} onClick={onRemove} />
    </li>
  );
}
