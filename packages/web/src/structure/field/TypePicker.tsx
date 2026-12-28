import { useEffect, useId, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { t } from '@sharetable/shared';
import type { FieldType } from '@sharetable/shared';
import { FIELD_ICONS, FIELD_NAMES } from '../../fields/fieldTypes.ts';
import { names } from '../../look/names.ts';
import { Icon } from '../../parts/Icon.tsx';
import { Popover } from '../../parts/Popover.tsx';
import { searchTypes } from './typeGroups.ts';
import type { OfferedTypes } from './typeGroups.ts';
import styles from './TypePicker.module.css';

/** The type of a field, chosen from a list with a search and one line on each. */
export function TypePicker({ type, offered, onChange }: { type: FieldType; offered: OfferedTypes; onChange: (type: FieldType) => void }) {
  const id = useId();
  const [anchor, setAnchor] = useState<Element | null>(null);
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const groups = searchTypes(text, offered.may);
  const all = groups.flatMap(({ types }) => types);
  const show = (index: number): void => { setAt(index); document.getElementById(`${id}-${index}`)?.scrollIntoView({ block: 'nearest' }); };
  const close = (): void => { setAnchor(null); setText(''); };
  const pick = (one: FieldType | undefined): void => { if (!one) return; close(); onChange(one); };
  const move = (event: KeyboardEvent): void => {
    const to = { ArrowDown: at + 1, ArrowUp: at - 1 }[event.key];
    if (to !== undefined) { event.preventDefault(); show((to + all.length) % Math.max(1, all.length)); }
    if (event.key === 'Enter') { event.preventDefault(); pick(all[at]?.type); }
  };
  // The type that is chosen now is in sight when the list opens.
  useEffect(() => { if (anchor) document.getElementById(`${id}-${at}`)?.scrollIntoView({ block: 'center' }); }, [anchor]);
  const open = (element: Element): void => { setAt(Math.max(0, searchTypes('', offered.may).flatMap(({ types }) => types).findIndex((one) => one.type === type))); setAnchor(element); };
  return (
    <div className={styles['picker']}>
      <span aria-hidden="true">{t('Type')}</span>
      <button type="button" className={styles['button']} aria-haspopup="listbox" aria-expanded={anchor !== null} aria-label={t('Type: {type}', { type: FIELD_NAMES[type] })}
        onClick={(event) => { open(event.currentTarget); }}>
        <Icon name={FIELD_ICONS[type]} /><span>{FIELD_NAMES[type]}</span><Icon name="down" size={12} />
      </button>
      {offered.note && <p>{offered.note}</p>}
      {anchor && (
        <Popover anchor={anchor} label={t('Type of the field')} onClose={close} onKeyDown={move}>
          <div className={styles['panel']}>
            <input role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={all[at] ? `${id}-${at}` : undefined} aria-label={t('Search for a type')} placeholder={t('Search')}
              autoComplete="off" value={text}
              onChange={({ target }) => { setText(target.value); setAt(0); }} />
            <div id={id} role="listbox" aria-label={t('Types')} className={styles['list']}>
              {groups.map(({ group, types }) => (
                <div key={group} role="group" aria-label={group}>
                  <p aria-hidden="true">{group}</p>
                  {types.map((one) => {
                    const index = all.indexOf(one);
                    return (
                      <div key={one.type} id={`${id}-${index}`} role="option" aria-selected={one.type === type} className={names(styles['type'], index === at && styles['at'])}
                        onPointerDown={(event) => { event.preventDefault(); }} onPointerMove={() => { setAt(index); }} onClick={() => { pick(one.type); }}>
                        <Icon name={FIELD_ICONS[one.type]} /><span><strong>{FIELD_NAMES[one.type]}</strong><small>{one.line}</small></span>{one.type === type && <Icon name="check" size={14} />}
                      </div>
                    );
                  })}
                </div>
              ))}
              {all.length === 0 && <p>{t('Nothing found')}</p>}
            </div>
          </div>
        </Popover>
      )}
    </div>
  );
}
