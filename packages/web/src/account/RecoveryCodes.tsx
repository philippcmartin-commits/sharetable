import { useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { COPY_BY_HAND, copyText } from '../parts/copyText.ts';
import { recoveryFileText } from './codes.ts';
import styles from './RecoveryCodes.module.css';

/** Shows recovery codes once and only lets go after they were saved. */
export function RecoveryCodes({ codes, onClose }: { codes: readonly string[]; onClose: () => void }) {
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const close = (): void => {
    if (!saved) {
      setMessage({ text: t('Tick that you saved them before you close this.'), bad: true });
      return;
    }
    onClose();
  };
  const copy = (): void => {
    void copyText(codes.join('\n'), list.current).then((isDone) => { setMessage(isDone ? { text: t('Recovery codes copied.'), bad: false } : { text: COPY_BY_HAND, bad: true }); });
  };
  const saveFile = (): void => {
    const url = URL.createObjectURL(new Blob([recoveryFileText(codes)], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = t('sharetable-recovery-codes.txt');
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };
  return (
    <Dialog title={t('Save your recovery codes')} onClose={close}
      actions={<Button look="main" onClick={close} disabled={!saved}>{t('Done')}</Button>}>
      <p>{t('These codes are shown only now. Each one signs you in once if you lose your phone.')}</p>
      <ul ref={list} className={styles['codes']}>
        {codes.map((code) => <li key={code}><code>{code}</code></li>)}
      </ul>
      <div className={styles['actions']}>
        <Button icon="copy" onClick={copy}>{t('Copy')}</Button>
        <Button icon="download" onClick={saveFile}>{t('Save as a file')}</Button>
      </div>
      {message && (
        <p role={message.bad ? 'alert' : 'status'} className={message.bad ? styles['bad'] : styles['note']}>
          {message.text}
        </p>
      )}
      <label className={styles['check']}>
        <input type="checkbox" checked={saved}
          onChange={(event) => {
            setSaved(event.target.checked);
            if (event.target.checked) setMessage((now) => (now?.bad ? null : now));
          }} />
        <span>{t('I have saved them')}</span>
      </label>
    </Dialog>
  );
}
