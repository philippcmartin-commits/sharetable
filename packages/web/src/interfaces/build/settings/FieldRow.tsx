import { useState } from 'react';
import { t } from '@toastable/shared';
import type { FieldDescription, PageSource, TableDescription } from '@toastable/shared';
import { FIELD_ICONS, isWritable } from '../../../fields/fieldTypes.ts';
import { ShowIf, ShowIfButton, withShowIf } from '../../../filter/ShowIf.tsx';
import { IconButton } from '../../../parts/Button.tsx';
import { Icon } from '../../../parts/Icon.tsx';
import { useBuilding } from '../building.ts';
import { Conditions } from './Conditions.tsx';
import styles from './Fields.module.css';

type Listed = PageSource['fields'][number];
interface Props {
  field: FieldDescription; /** undefined: not on the page. */ listed: Listed | undefined; /** What needs it, and so keeps it shown. */ neededBy: string | undefined;
    /** What uses it without showing it. */ usedBy: string | undefined;
  mayEdit: boolean; /** Where conditions can decide whether it is shown: its table. */ conditional: TableDescription | null;
  onShown: (isShown: boolean) => void; onListed: (changes: Partial<Listed> | ((listed: Listed) => Listed), topic?: string) => void;
  onUp: (() => void) | null; onDown: (() => void) | null;
}
/** One field: whether it is shown, whether it can be changed, and its place. */
export function FieldRow({ field, listed, neededBy, usedBy, mayEdit, conditional, onShown, onListed, onUp, onDown }: Props) {
  const { base } = useBuilding();
  const [isOpen, setOpen] = useState(false);
  const isShown = listed?.shown ?? false;
  const isEditable = isShown && listed?.editable === true;
  const linked = field.type === 'link' ? base.tables.find(({ id }) => id === field.options.tableId) : undefined;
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
      {isShown && isOpen && conditional && (
        <ShowIf name={field.name} showIf={listed?.showIf}>
          <Conditions base={base} table={conditional} mayUseMe={false} filter={listed?.showIf ?? null} none={t('It is always shown.')}
            onChange={(showIf) => { onListed((now) => withShowIf(now, showIf), `showing ${field.id}` /* no text */); }} />
        </ShowIf>
      )}
      {isEditable && linked && (
        <div className={styles['choices']}>
          <strong>{t('Records of {table} that can be chosen', { table: linked.name })}</strong>
          <Conditions base={base} table={linked} filter={listed.linkChoices} none={t('None yet. Add a condition that says which ones. Readers can search all that fit.')}
            onChange={(linkChoices) => { onListed({ linkChoices }, `choices ${field.id}` /* no text */); }} />
        </div>
      )}
    </>
  );
}
