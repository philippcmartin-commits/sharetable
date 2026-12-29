import { useEffect, useRef, useState } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription, FieldDescription, Id, ReadCell, TableDescription } from '@toastable/shared';
import { messageOf } from '../api/ApiError.ts';
import { isBehindPage } from '../api/door.ts';
import { RecordButton } from '../clicks/RecordButton.tsx';
import { CellEditor } from '../fields/CellEditor.tsx';
import { addressOf, tabOf } from '../fields/addresses.ts';
import { CellView } from '../fields/CellView.tsx';
import { FIELD_ICONS, isWritable } from '../fields/fieldTypes.ts';
import { itemsOf, lookOf } from '../fields/look.ts';
import { guess } from '../fields/guess.ts';
import { FileList } from '../files/FileList.tsx';
import { Button } from '../parts/Button.tsx';
import { Icon } from '../parts/Icon.tsx';
import { tell } from '../parts/Toasts.tsx';
import { basePlace, goTo } from '../state/place.ts';
import { useStore } from '../state/store.ts';
import { SignAt } from '../syncs/SignAt.tsx';
import { zoneSign } from '../fields/zones.ts';
import { fieldSign, whyFixed } from '../syncs/signs.ts';
import { pendingKey } from '../table/Changes.ts';
import { changesOf } from '../table/openChanges.ts';
import type { Known } from '../table/TableData.ts';
import { dropUnsaved, unsettled } from '../table/unsettled.ts';
import styles from './FieldValue.module.css';

/** They choose from a list that only opens when somebody wants to change something. */
const CHOSEN = new Set(['singleSelect', 'multiSelect', 'singleUser', 'multiUser', 'link']);
export interface FieldValueProps {
  base: BaseDescription; table: TableDescription; field: FieldDescription; record: Known; mayChange: boolean;
  /** `ifRevision`: the record as it was when the person began. */ onSave: (field: FieldDescription, value: unknown, ifRevision?: number) => void; onLeave: () => void;
}
export function FieldValue({ base, table, field, record, mayChange, onSave, onLeave }: FieldValueProps) {
  const look = lookOf(field, base);
  const key = pendingKey(record.id, field.id);
  const unsaved = useStore(unsettled).unsaved.find((one) => one.key === key);
  // What couldn't be saved stays in the field, so that nobody has to write it twice.
  const kept = unsaved && guess(field, unsaved.edit.fields[field.id]);
  const value = kept === undefined ? record.fields[field.id] as ReadCell | undefined : kept;
  const canWrite = mayChange && isWritable(field);
  /** The record as it was when the list was opened. null: the list is closed. */ const [choosing, setChoosing] = useState<number | null>(null);
  const isChoosing = choosing !== null;
  const button = useRef<HTMLButtonElement>(null);
  const wasChoosing = useRef(false);
  useEffect(() => { if (wasChoosing.current && !isChoosing) button.current?.focus({ preventScroll: true }); wasChoosing.current = isChoosing; }, [isChoosing]);
  /** Known from the moment someone goes into the field until the first save. After that a check would find their own change. */
  const began = useRef<number | undefined>(undefined);
  const save = (next: unknown, revision = began.current): void => { onSave(field, next, unsaved ? unsaved.edit.ifRevision : revision); began.current = undefined; };
  // An own change that is still on its way would look like one of somebody else.
  const begin = (): void => { if (!changesOf({ baseId: base.id, tableId: table.id }).state.get().pending.has(key)) began.current ??= record.revision; };
  const isEmpty = itemsOf(value).length === 0;
  const address = addressOf(value, look);
  const body = (): React.ReactNode => {
    if (look.as === 'button') return <div className={styles['fixed']}><RecordButton field={field} record={record} look={look} /></div>;
    if (field.type === 'attachment' && !canWrite) return <FileList field={field} value={value} place={{ baseId: base.id, tableId: table.id, recordId: record.id }} onSave={null} onAdded={() => {}} />;
    if (canWrite && CHOSEN.has(field.type)) {
      if (isChoosing) return <div className={styles['choosing']}><CellEditor field={field} look={look} value={value} start={null} place="cell" 
        onSave={(next) => { setChoosing(null); save(next, choosing); }} onClose={() => { setChoosing(null); }} /></div>;
      return (
        <div className={styles['chosen']}>
          {field.type === 'link' && !isEmpty && <Linked base={base} field={field} value={value} />}
          <button ref={button} type="button" aria-haspopup="listbox" aria-label={t('{field}, change', { field: field.name })} onClick={() => { setChoosing(record.revision); }}>
            {field.type === 'link' || isEmpty ? <span className={styles['none']}>{isEmpty ? t('Choose') : t('Change')}</span> : <CellView value={value} look={look} size="full" />}
          </button>
        </div>
      );
    }
    if (canWrite) return <CellEditor field={field} look={look} value={value} start={null} place="record" recordId={record.id} onSave={(next) => { save(next); }} onClose={(after) => { if (after !== 'gone') onLeave(); }} />;
    if (field.type === 'link' && !isEmpty) return <div className={styles['fixed']}><Linked base={base} field={field} value={value} /></div>;
    return <div className={styles['fixed']}>{isEmpty && look.as !== 'checkbox' ? <span className={styles['none']}>{t('Empty')}</span> : <CellView value={value} look={look} size="full" />}</div>;
  };
  return (
    <section className={styles['field']} aria-label={field.name} onFocus={(event) => { if (event.target instanceof HTMLInputElement
      || event.target instanceof HTMLTextAreaElement) begin(); }} onBlur={() => { began.current = undefined; }}>
      <h3><Icon name={FIELD_ICONS[field.type]} size={14} />{field.name}<SignAt sign={fieldSign(table, field.id)} /><SignAt sign={zoneSign(field, base)} />
        {canWrite && address && <a href={address} target={tabOf(address)} rel="noopener noreferrer">{t('Open')}</a>}</h3>
      {field.description && <p>{field.description}</p>}
      {mayChange && whyFixed(table, field.id) && <p>{whyFixed(table, field.id)}</p>}
      <div data-place="record">{body()}</div>
      {unsaved && <p role="alert" className={styles['unsaved']}>{t('Not saved: {why}', { why: messageOf(unsaved.error) })} <Button look="quiet" onClick={() => { tell(unsaved.again()); }}>{t('Try again')}</Button>
        <Button look="quiet" onClick={() => { dropUnsaved([key]); }}>{t('Discard')}</Button></p>}
    </section>
  );
}
/** Linked records lead to where they are. On a page of an interface they are only names: nobody has said that its readers may see more of them. */
function Linked({ base, field, value }: { base: BaseDescription; field: FieldDescription; value: ReadCell | undefined }) {
  const table = field.type === 'link' && !isBehindPage(base.id) ? base.tables.find(({ id }) => id === field.options.tableId) : undefined;
  return itemsOf(value).map((one) => {
    if (typeof one !== 'object' || !('id' in one) || !('name' in one)) return null;
    const name = one.name || t('Unnamed record');
    return table ? <button key={one.id} type="button" className={styles['linked']} title={t('Open {name}', { name })} onClick={() => { goTo(basePlace(base.id, { tableId: table.id,
      viewId: table.views[0]?.id ?? null, recordId: one.id as Id<'record'> })); }}>{name}</button>
      : <span key={one.id} className={styles['linked']}>{name}</span>;
  });
}
