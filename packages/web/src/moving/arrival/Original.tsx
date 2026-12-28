import { useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { COPY_BY_HAND, copyText } from '../../parts/copyText.ts';
import { say } from '../../parts/Toasts.tsx';
import styles from './Arrival.module.css';

/** How something was in the other program. It comes from outside, so it is text and nothing else. */
export function Original({ text, where }: { text: string; where: string }) {
  const [isOpen, setOpen] = useState(false);
  const place = useRef<HTMLPreElement>(null);
  const copy = async (): Promise<void> => { say(await copyText(text, place.current) ? t('Copied.') : COPY_BY_HAND); };
  return (
    <div className={styles['original']}>
      <div className={styles['row']}>
        <Button look="quiet" aria-expanded={isOpen} aria-label={isOpen ? t('Hide the original of {where}', { where }) : t('Show the original of {where}', { where })}
          onClick={() => { setOpen(!isOpen); }}>{isOpen ? t('Hide the original') : t('Show the original')}</Button>
        {isOpen && <Button look="quiet" icon="copy" aria-label={t('Copy the original of {where}', { where })} onClick={() => { void copy(); }}>{t('Copy')}</Button>}
      </div>
      {isOpen && <pre ref={place} tabIndex={0} role="region" aria-label={t('Original of {where}', { where })}>{text}</pre>}
    </div>
  );
}
