import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '@toastable/shared';
import styles from './LookEditor.module.css';

const COLOUR = /^#[0-9a-f]{6}$/i;
/** With or without "#", and short ones as people know them from elsewhere. null: this is no colour. */
export function colourFrom(text: string): string | null {
  const digits = text.trim().replace(/^#/, '');
  const full = `#${digits.length === 3 ? [...digits].map((one) => one + one).join('') : digits}`;
  return COLOUR.test(full) ? full.toLowerCase() : null;
}
/** A colour from the picker of the browser, or written as #rrggbb. */
export function ColourChoice({ label, value, onChange, children }: { label: string; value: string; onChange: (colour: string) => void; children?: ReactNode }) {
  const id = useId();
  const [text, setText] = useState(value);
  useEffect(() => { setText(value); }, [value]);
  const isWrong = colourFrom(text) === null;
  return (
    <div className={styles['colour']}>
      <input type="color" aria-label={t('{name}, choose', { name: label })} value={value} onChange={({ target }) => { onChange(target.value); }} />
      <input type="text" aria-label={t('{name}, as #rrggbb', { name: label })} value={text} maxLength={9} spellCheck={false} autoComplete="off" aria-invalid={isWrong || undefined} aria-describedby={isWrong ? id : undefined}
        onChange={({ target }) => { setText(target.value); const next = colourFrom(target.value); if (next && next !== value && target.value.trim().replace(/^#/, '').length === 6) onChange(next); }}
        onBlur={() => { const next = colourFrom(text); setText(next ?? value); if (next && next !== value) onChange(next); }} />
      {children}
      {isWrong && <p id={id} className={styles['bad']}>{t('A colour is written like #1f7a5c')}</p>}
    </div>
  );
}
