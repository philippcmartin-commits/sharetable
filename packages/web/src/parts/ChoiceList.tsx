import { useId, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { t } from '@toastable/shared';
import { names } from '../look/names.ts';
import { Icon } from './Icon.tsx';
import { Popover } from './Popover.tsx';
import styles from './ChoiceList.module.css';

export interface Choice { id: string; name: string; hue?: string; /** Tells two with the same name apart. */ beside?: string | undefined }
/** A button that shows what is chosen, and behind it a list with a search. `onSearch`: the list comes from the server. */
export function ChoiceList({ label, many, chosen, choices, isLoading = false, onSearch, onChange }: {
  label: string; many: boolean; chosen: readonly string[]; choices: readonly Choice[]; isLoading?: boolean; onSearch?: (text: string) => void; onChange: (ids: string[]) => void;
}) {
  const id = useId();
  const [anchor, setAnchor] = useState<Element | null>(null);
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const shown = onSearch ? choices : choices.filter(({ name }) => name.toLowerCase().includes(text.trim().toLowerCase()));
  const close = (): void => { setAnchor(null); setText(''); setAt(0); onSearch?.(''); };
  const pick = (one: Choice | undefined): void => {
    if (!one) return;
    if (!many) { onChange([one.id]); close(); return; }
    onChange(chosen.includes(one.id) ? chosen.filter((other) => other !== one.id) : [...chosen, one.id]);
  };
  const move = (event: KeyboardEvent): void => {
    const to = { ArrowDown: at + 1, ArrowUp: at - 1 }[event.key];
    if (to !== undefined) { event.preventDefault(); const next = (to + shown.length) % Math.max(1, shown.length); setAt(next); document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' }); }
    if (event.key === 'Enter') { event.preventDefault(); pick(shown[at]); }
  };
  const picked = chosen.map((one) => choices.find((choice) => choice.id === one)).filter((one) => one !== undefined);
  return (
    <>
      <button type="button" className={styles['button']} aria-haspopup="listbox" aria-expanded={anchor !== null} aria-label={`${label}: ${picked.map(({ name }) => name).join(', ') || t('none|of a list')}`}
        onClick={(event) => { setAnchor(event.currentTarget); }}>
        {picked.length === 0 ? <span className={styles['none']}>{isLoading && chosen.length > 0 ? '…' : t('Choose')}</span> : picked.map((one) => <span key={one.id} className={styles['tag']} data-hue={one.hue ?? ''}>{one.name}</span>)}
        <Icon name="down" size={12} />
      </button>
      {anchor && (
        <Popover anchor={anchor} label={label} onClose={close} onKeyDown={move}>
          <div className={styles['panel']}>
            <input role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={shown[at] ? `${id}-${at}` : undefined} aria-label={t('Search in {name}', { name: label })} placeholder={t('Search')} value={text}
              onChange={({ target }) => { setText(target.value); setAt(0); onSearch?.(target.value); }} />
            <ul id={id} role="listbox" aria-label={label} aria-multiselectable={many}>
              {shown.map((one, index) => (
                <li key={one.id} id={`${id}-${index}`} role="option" aria-selected={chosen.includes(one.id)} className={names(index === at && styles['at'])}
                  onPointerDown={(event) => { event.preventDefault(); }} onPointerMove={() => { setAt(index); }} onClick={() => { pick(one); }}>
                  <span className={styles['check']}>{chosen.includes(one.id) && <Icon name="check" size={14} />}</span><span className={styles['tag']} data-hue={one.hue ?? ''}>{one.name}</span>
                </li>
              ))}
            </ul>
            {shown.length === 0 && <p>{isLoading ? t('Loading…') : t('Nothing found')}</p>}
          </div>
        </Popover>
      )}
    </>
  );
}
