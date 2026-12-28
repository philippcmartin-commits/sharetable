import { useId, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { t } from '@sharetable/shared';
import { names } from '../look/names.ts';
import { IconButton } from './Button.tsx';
import { Icon } from './Icon.tsx';
import type { IconName } from './Icon.tsx';
import { Popover } from './Popover.tsx';
import styles from './Menu.module.css';

/** `line`: a line above it. `why`: it can't be used, and this says why. `isNew`: a dot, for something nobody has looked at yet. */
export interface MenuItem { label: string; icon?: IconName; onSelect: () => void; danger?: boolean; line?: boolean; why?: string | undefined; checked?: boolean; hint?: string; isNew?: boolean }

export function Menu({ anchor, items, onClose, end = false, label, head }: { anchor: Element | DOMRect; items: readonly MenuItem[]; onClose: () => void; end?: boolean; label: string; head?: ReactNode }) {
  const id = useId();
  const move = (event: KeyboardEvent<HTMLDivElement>): void => {
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (to !== undefined) { event.preventDefault(); all.at(to % all.length)?.focus(); return; }
    // Typing the first letter goes to the next entry that begins with it.
    if (event.key.length === 1 && /\S/.test(event.key) && !event.ctrlKey && !event.metaKey) {
      const next = [...all.slice(at + 1), ...all.slice(0, at + 1)].find((one) => one.textContent?.trim().toLowerCase().startsWith(event.key.toLowerCase()));
      next?.focus();
    }
  };
  return (
    <Popover anchor={anchor} onClose={onClose} end={end} label={label} onKeyDown={move}>
      {head}
      <div role="menu" aria-label={label} className={styles['menu']}>
        {items.map((item, at) => (
          <button key={item.label} type="button" role={item.checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={item.checked}
            aria-disabled={item.why ? true : undefined} aria-label={item.why ? item.label : undefined} aria-describedby={item.why ? `${id}-${at}` : undefined}
            className={names(styles['item'], item.danger && styles['danger'], item.line && styles['line'])}
            onClick={() => { if (item.why) return; onClose(); item.onSelect(); }}>
            <span className={styles['picture']}>{item.icon ? <Icon name={item.icon} /> : item.checked ? <Icon name="check" /> : null}</span>
            <span>{item.label}{item.why && <small id={`${id}-${at}`}>{item.why}</small>}</span>{item.hint && <kbd>{item.hint}</kbd>}{item.isNew && <i role="img" aria-label={t('not seen yet')} className={styles['new']} />}
          </button>
        ))}
      </div>
    </Popover>
  );
}
/** The three dots with a menu behind them. Nothing at all if there is nothing to choose. */
export function MenuButton({ label, items, icon = 'dots', head }: { label: string; items: readonly MenuItem[]; icon?: IconName; head?: ReactNode }) {
  const [anchor, setAnchor] = useState<Element | null>(null);
  if (items.length === 0) return null;
  return (
    <>
      <IconButton icon={icon} label={label} aria-haspopup="menu" aria-expanded={anchor !== null} onClick={(event) => { event.stopPropagation(); setAnchor(anchor ? null : event.currentTarget); }} />
      {anchor && <Menu anchor={anchor} items={items} label={label} head={head} end onClose={() => { setAnchor(null); }} />}
    </>
  );
}
