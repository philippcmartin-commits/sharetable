import { useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { COPY_BY_HAND, copyText } from '../parts/copyText.ts';
import { TextField } from '../parts/TextField.tsx';
import { Front } from './Front.tsx';
import styles from './Front.module.css';

/** Instead of the app in a browser that blocks cookies. ShareTable can open in a browser that somebody hardly uses and has set up like that long ago. */
export function NothingKept() {
  const place = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState('');
  const copy = (text: string, done: string): void => { void copyText(text, place.current?.querySelector('input')).then((isDone) => { setMessage(isDone ? done : COPY_BY_HAND); }); };
  return (
    <Front title={t('Your browser blocks cookies')}>
      <p>{t('ShareTable needs one to keep you signed in. It stays on this device and follows nobody. Your tables are not affected.')}</p>
      <p>{t('In the settings of your browser, look for “cookies” and add this address to those that are allowed. Everything else can stay blocked.')}</p>
      <div ref={place}><TextField label={t('Address to allow')} value={location.origin} onChange={() => {}} readOnly /></div>
      <Button onClick={() => { copy(location.origin, t('The address is copied.')); }}>{t('Copy the address')}</Button>
      <Button look="main" wide onClick={() => { location.reload(); }}>{t('Try again')}</Button>
      <p className={styles['small']}>{t('Or go on in another browser on this computer.')}</p>
      {/* With what stands behind the "#": the code of a link, which the other browser needs. */}
      <Button onClick={() => { copy(location.href, t('The link is copied. Paste it into the address line of the other browser, and give it to nobody.')); }}>{t('Copy the link to this page')}</Button>
      <p role="status">{message}</p>
    </Front>
  );
}
