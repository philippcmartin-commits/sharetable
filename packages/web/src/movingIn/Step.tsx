import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import styles from './MovingIn.module.css';

/** One step of a way. The focus goes to its heading, so that whoever listens or uses the keyboard begins at its top. `next`: what the main button does.
 * `isLong`: a page with many fields, where Enter in one of them shouldn't begin anything. */
export function Step({ title, isShown, onBack, next, isLong = false, children }: {
  title: string; isShown: boolean; onBack: () => void; next?: { label: string; busy: boolean; disabled?: boolean; run: () => void } | undefined; isLong?: boolean; children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (isShown) heading.current?.focus(); }, [isShown]);
  const run = (): void => { if (next && !next.busy && !next.disabled) next.run(); };
  return (
    <form className={styles['step']} aria-label={title} noValidate onSubmit={(event) => { event.preventDefault(); if (!isLong) run(); }}>
      <h2 ref={heading} tabIndex={-1}>{title}</h2>
      {children}
      <div className={styles['actions']}>
        <Button onClick={onBack}>{t('Back')}</Button>
        {next && <Button look="main" {...(isLong ? { onClick: run } : { type: 'submit' })} busy={next.busy} disabled={next.disabled}>{next.label}</Button>}
      </div>
    </form>
  );
}
