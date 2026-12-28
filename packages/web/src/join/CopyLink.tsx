import { useRef } from 'react';
import { t } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { COPY_BY_HAND, copyText } from '../parts/copyText.ts';
import { say } from '../parts/Toasts.tsx';
import styles from './Join.module.css';

/** A link to look at and to copy. `name`: what it is. */
export function CopyLink({ link, name }: { link: string; name: string }) {
  const input = useRef<HTMLInputElement>(null);
  const copy = (): void => { void copyText(link, input.current).then((done) => { say(done ? t('Copied.') : COPY_BY_HAND, { bad: !done }); }); };
  return (
    <div className={styles['copy']}>
      <input ref={input} className={styles['link']} readOnly value={link} aria-label={name} onFocus={(event) => { event.target.select(); }} />
      <Button icon="copy" onClick={copy}>{t('Copy link')}</Button>
    </div>
  );
}
