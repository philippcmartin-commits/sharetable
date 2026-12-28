import { useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { Expression } from '@sharetable/shared';
import { names } from '../../look/names.ts';
import { Icon } from '../../parts/Icon.tsx';
import type { Target } from './fitting.ts';
import { PillMenu } from './PillMenu.tsx';
import { pillName, pillText, recordName } from './pillNames.ts';
import type { Scope } from './scope.ts';
import { ValuePicker } from './ValuePicker.tsx';
import styles from './Values.module.css';

/** A setting that takes one value from the automation and no text: which record, which list, the left side of a condition. */
export function OneValue({ label, scope, target, value, onChange }: {
  label: string; scope: Scope; target: Target; value: Expression | null | undefined; onChange: (value: Expression | null) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<'picker' | 'menu' | null>(null);
  const name = value ? (target.takes === 'record' ? recordName : pillName)(value, scope) : null;
  return (
    <>
      <button ref={button} type="button" className={styles['one']} aria-haspopup="dialog" aria-expanded={open !== null}
        aria-label={`${t('{name}: {text}', { name: label, text: name ? pillText(name) : t('not chosen') })}${name?.problem ? `. ${name.problem}` : ''}`}
        onClick={() => { setOpen(value ? 'menu' : 'picker'); }}>
        {name ? <span className={names(styles['pill'], name.problem && styles['broken'])}>{name.from && <i
          className={styles['from']}>{name.from}</i>}{[name.name, ...name.signs].join(' · ')}</span> : <span className={styles['none']}>{t('Choose a value')}</span>}
        <Icon name="down" size={12} />
      </button>
      {name?.problem && <p role="alert" className={styles['trouble']}>{name.problem}</p>}
      {open === 'menu' && button.current && value && <PillMenu anchor={button.current} scope={scope} expression={value} onChange={onChange} onOther={() => { setOpen('picker'); }}
        onRemove={() => { onChange(null); }} onClose={() => { setOpen(null); }} />}
      {open === 'picker' && button.current && <ValuePicker anchor={button.current} scope={scope} target={target} onPick={(next) => { setOpen(null); onChange(next); }}
        onClose={() => { setOpen(null); }} />}
    </>
  );
}
