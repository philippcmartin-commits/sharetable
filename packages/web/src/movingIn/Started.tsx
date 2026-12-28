import { useEffect, useRef } from 'react';
import { t } from '@sharetable/shared';
import type { MoveState } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { MoveProgress } from '../moving/MoveProgress.tsx';
import type { MoveSource } from '../state/place.ts';
import styles from './MovingIn.module.css';

/** It goes on by itself from here. */
export function Started({ move, from, onAgain }: { move: MoveState; from: MoveSource; onAgain: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return (
    <section className={styles['step']} aria-label={t('Under way')}>
      <h2 ref={heading} tabIndex={-1}>{t('It is under way')}</h2>
      <p className={styles['text']}>{t('You can leave this page or close the browser. ShareTable goes on, and tells you here when the new base is ready. Until then nobody sees it.')}</p>
      <MoveProgress id={move.id} />
      {from === 'airtable' && <p className={styles['text']}>{t('ShareTable forgets the token when this is over. Nobody needs it then, so delete it in Airtable, where you made it.')}</p>}
      {from === 'baserow' && <p className={styles['text']}>{t('ShareTable forgets the login when this is over. If you made a token only for this, delete it in Baserow.')}</p>}
      <div><Button onClick={onAgain}>{t('Move another base')}</Button></div>
    </section>
  );
}
