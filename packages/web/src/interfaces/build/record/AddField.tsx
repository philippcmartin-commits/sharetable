import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { t } from '@toastable/shared';
import type { FieldDescription, Id } from '@toastable/shared';
import { FIELD_ICONS } from '../../../fields/fieldTypes.ts';
import { Button } from '../../../parts/Button.tsx';
import { Icon } from '../../../parts/Icon.tsx';
import { Popover } from '../../../parts/Popover.tsx';
import styles from './AddField.module.css';

interface Props { /** Not on the page yet. */ fields: readonly FieldDescription[]; /** What it also means, if anything. */ hint: string | null; onAdd: (id: Id<'field'>) => void }
/** A list of the fields that aren't on the page. `label`: of a plus between two rows; without one it is the button at the end. */
export function AddField({ label, ...rest }: Props & { label?: string }) {
  const [anchor, setAnchor] = useState<Element | null>(null);
  const onOpen = (event: { currentTarget: Element }): void => { setAnchor(event.currentTarget); };
  return (
    <>
      {label === undefined ? <Button look="quiet" icon="plus" data-add="" aria-haspopup="dialog" aria-expanded={anchor !== null} onClick={onOpen}>{t('Add a field')}</Button>
        // The keyboard gets there by the button at the end and the arrow keys, instead of through a plus after each row.
        : <button type="button" tabIndex={-1} className={styles['between']} aria-label={label} title={label} aria-haspopup="dialog" aria-expanded={anchor !== null} onClick={onOpen}><Icon name="plus" size={14} /></button>}
      {anchor && <Popover anchor={anchor} label={t('Add a field')} onClose={() => { setAnchor(null); }}><Choices {...rest} onAdd={(id) => { setAnchor(null); rest.onAdd(id); }} /></Popover>}
    </>
  );
}
function Choices({ fields, hint, onAdd }: Props) {
  const [text, setText] = useState('');
  const found = fields.filter(({ name }) => name.toLowerCase().includes(text.trim().toLowerCase()));
  if (fields.length === 0) return <p className={styles['hint']}>{t('All fields of the table are on the page already.')}</p>;
  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) { event.preventDefault(); const [first] = found; if (first) onAdd(first.id); }
    if (by === undefined) return;
    event.preventDefault();
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>('input, button')];
    all[all.indexOf(document.activeElement as HTMLElement) + by]?.focus();
  };
  return (
    <div className={styles['panel']} onKeyDown={onKeyDown}>
      <input aria-label={t('Find a field')} placeholder={t('Find a field')} value={text} onChange={({ target }) => { setText(target.value); }} />
      <ul aria-label={t('Fields that are not on the page')}>
        {found.map(({ id, name, type }) => <li key={id}><button type="button" onClick={() => { onAdd(id); }}><Icon name={FIELD_ICONS[type]} size={14} /><span>{name}</span></button></li>)}
      </ul>
      {found.length === 0 && <p className={styles['hint']}>{t('Nothing found')}</p>}
      {hint && <p className={styles['hint']}>{hint}</p>}
    </div>
  );
}
