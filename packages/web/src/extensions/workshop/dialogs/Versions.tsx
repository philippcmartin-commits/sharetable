import { t } from '@sharetable/shared';
import type { ExtensionFiles, Id } from '@sharetable/shared';
import { call } from '../../../api/call.ts';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { Failed, Loading } from '../../../parts/Loading.tsx';
import { When } from '../../../parts/When.tsx';
import { useLoad } from '../../../parts/useLoad.ts';
import { tell } from '../../../parts/Toasts.tsx';
import styles from './Dialogs.module.css';

interface VersionsProps { params: { workspaceId: Id<'workspace'>; extensionId: Id<'extension'> }; onTake: (version: number, files: ExtensionFiles) => void; onClose: () => void }
/** Everything that was published. */
export function Versions({ params, onTake, onClose }: VersionsProps) {
  const loaded = useLoad(params.extensionId, () => call('listExtensionVersions', { params }));
  const take = async (version: number): Promise<void> => { onTake(version, (await call('readExtensionVersion', { params: { ...params, version: String(version) } })).files); onClose(); };
  return (
    <Dialog size="l" title={t('Versions')} onClose={onClose} actions={<Button onClick={onClose}>{t('Close')}</Button>}>
      {loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : loaded.state === 'loading' ? <Loading /> : (
        <ol className={styles['versions']}>
          {loaded.data.versions.map(({ version, note, publishedAt, publishedBy }) => (
            <li key={version}>
              <div>
                <h3>{t('Version {version}', { version: String(version) })}</h3>
                <p className={styles['soft']}>{publishedBy?.name ?? t('Somebody who is gone')}, <When at={publishedAt} /></p>
                {note.trim() !== '' && <p className={styles['note']}>{note}</p>}
              </div>
              <Button onClick={() => { tell(take(version)); }}>{t('Take version {version} into the draft', { version: String(version) })}</Button>
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  );
}
