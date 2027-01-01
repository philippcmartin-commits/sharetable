import { useState } from 'react';
import { t } from '@toastable/shared';
import type { FieldDescription, TableDescription } from '@toastable/shared';
import { FIELD_ICONS, isWritable } from '../../../fields/fieldTypes.ts';
import { ShowIfButton } from '../../../filter/ShowIf.tsx';
import { IconButton } from '../../../parts/Button.tsx';
import { Icon } from '../../../parts/Icon.tsx';
import { OfferedRecords, ShownOnlyIf } from './FieldConditions.tsx';
import styles from './Fields.module.css';
import type { Listed, ListedChange } from './fieldSettings.ts';

interface Props {
  field: FieldDescription; /** undefined: not on the page. */ listed: Listed | undefined; /** What needs it, and so keeps it shown. */ neededBy: string | undefined;
    /** What uses it without showing it. */ usedBy: string | undefined;
  mayEdit: boolean; /** Where conditions can decide whether it is shown: its table. */ conditional: TableDescription | null;
  onShown: (isShown: boolean) => void; onListed: (changes: ListedChange, topic?: string) => void;
  onUp: (() => void) | null; onDown: (() => void) | null;
}
/** One field: whether it is shown, whether it can be changed, and its place. */
export function FieldRow({ field, listed, neededBy, usedBy, mayEdit, conditional, onShown, onListed, onUp, onDown }: Props) {
  const [isOpen, setOpen] = useState(false);
  const isShown = listed?.shown ?? false;
  const isEditable = isShown && listed?.editable === true;
  return (
    <>
      <div className={styles['row']}>
        <label className={styles['field']} title={neededBy && t('It has to be shown, because it is needed for {what}.', { what: neededBy })}>
          <input type="checkbox" checked={isShown} disabled={isShown && neededBy !== undefined} onChange={({ target }) => { onShown(target.checked); }} />
          <Icon name={FIELD_ICONS[field.type]} size={14} /><span>{field.name}</span>
        </label>
        {mayEdit && isShown && (isWritable(field) || isEditable) && (
          <label className={styles['edit']}><input type="checkbox" aria-label={t('{name} can be changed', { name: field.name })} checked={isEditable}
            onChange={({ target }) => { onListed({ editable: target.checked }); }} /><span aria-hidden="true">{t('Can be changed')}</span></label>
        )}
        {isShown && <span className={styles['order']}>
          {conditional && <ShowIfButton name={field.name} showIf={listed?.showIf} isOpen={isOpen} onToggle={() => { setOpen(!isOpen); }} />}
          <IconButton icon="up" label={t('Move {name} up', { name: field.name })} disabled={!onUp} onClick={onUp ?? undefined} /><IconButton icon="down" label={t('Move {name} down', { name: field.name })} disabled={!onDown}
            onClick={onDown ?? undefined} />
        </span>}
      </div>
      {isShown && neededBy && <p className={styles['note']}>{t('Needed for {what}.', { what: neededBy })}</p>}
      {!isShown && usedBy && <p className={styles['note']}>{t('Not shown, but used for {what}.', { what: usedBy })}</p>}
      {listed && isShown && isOpen && conditional && <ShownOnlyIf field={field} listed={listed} table={conditional} onListed={onListed} />}
      {listed && <OfferedRecords field={field} listed={listed} onListed={onListed} />}
    </>
  );
}
