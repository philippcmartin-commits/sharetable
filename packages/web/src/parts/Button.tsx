import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { names } from '../look/names.ts';
import { Icon } from './Icon.tsx';
import type { IconName } from './Icon.tsx';
import styles from './Button.module.css';

interface Common extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> { icon?: IconName; ref?: Ref<HTMLButtonElement> }
/** `main`: the one thing to do here. `quiet`: without a frame. `busy`: it works, a second click does nothing. */
export function Button({ look = 'plain', icon, busy = false, wide = false, children, onClick, ...rest }: Common & { look?: 'main' | 'plain' | 'quiet' | 'danger'; busy?: boolean; wide?: boolean; children: ReactNode }) {
  return (
    <button type="button" {...rest} aria-busy={busy || undefined} onClick={busy ? (event) => { event.preventDefault(); } : onClick} className={names(styles['button'], styles[look], wide && styles['wide'], busy && styles['busy'])}>
      {icon && <Icon name={icon} />}<span>{children}</span>
    </button>
  );
}
/** Only a picture. `label` is read out and shown when the pointer rests on it. */
export const IconButton = ({ icon, label, pressed, ...rest }: Common & { icon: IconName; label: string; pressed?: boolean }) => (
  <button type="button" title={label} aria-label={label} aria-pressed={pressed} {...rest} className={names(styles['button'], styles['quiet'], styles['square'])}><Icon name={icon} /></button>
);
