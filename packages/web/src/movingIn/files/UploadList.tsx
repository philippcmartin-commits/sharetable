import { t } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { sizeText } from '../../files/fileKinds.ts';
import type { Upload } from './importDraft.ts';
import styles from './Files.module.css';

/** Files on their way, each with its progress and a way to stop it. */
export function UploadList({ uploads, onStop, onRetry }: { uploads: readonly Upload[]; onStop: (key: number) => void; onRetry: (key: number) => void }) {
  if (uploads.length === 0) return null;
  return (
    <ul className={styles['uploads']} aria-label={t('Files on their way')}>
      {uploads.map(({ key, file, state, share, message, canRetry }) => (
        <li key={key} data-state={state}>
          <div>
            <p className={styles['foreign']}>{file.name}</p>
            <p className={styles['small']} role={state === 'failed' ? 'alert' : undefined}>{message ?? stateText(state, share, file.size)}</p>
            {state === 'sending' && <progress aria-label={t('Sending {name}', { name: file.name })} max={1} value={share} />}
            {state === 'reading' && <progress aria-label={t('Reading {name}', { name: file.name })} />}
          </div>
          {state === 'failed' && canRetry && <Button aria-label={t('Try {name} again', { name: file.name })} onClick={() => { onRetry(key); }}>{t('Try again')}</Button>}
          <Button look="quiet" aria-label={state === 'failed' ? t('Take {name} off the list', { name: file.name }) : t('Cancel {name}', { name: file.name })}
            onClick={() => { onStop(key); }}>{state === 'failed' ? t('Take off') : t('Cancel')}</Button>
        </li>
      ))}
    </ul>
  );
}
function stateText(state: Upload['state'], share: number, size: number): string {
  if (state === 'waiting') return t('{size}, waits for the ones before it', { size: sizeText(size) });
  return state === 'reading' ? t('It is here and being read') : t('{percent}% of {size}', { percent: Math.floor(share * 100), size: sizeText(size) });
}
