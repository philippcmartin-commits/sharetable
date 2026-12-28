import { lazy, Suspense, useEffect, useId, useState } from 'react';
import type { ClipboardEvent, DragEvent } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { FieldDescription, ReadCell } from '@sharetable/shared';
import { messageOf } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { names } from '../look/names.ts';
import { IconButton } from '../parts/Button.tsx';
import { Icon } from '../parts/Icon.tsx';
import { say } from '../parts/Toasts.tsx';
import { holdPage } from '../state/leaving.ts';
import { changesOf } from '../table/openChanges.ts';
import { endingOf, shownAs, sizeText } from './fileKinds.ts';
import { filesIn, renewFor } from './renewed.ts';
import styles from './FileList.module.css';

const FileViewer = lazy(() => import('./FileViewer.tsx'));
interface CellAddress { baseId: string; tableId: string; recordId: string }

/** The files of one cell. `onSave`: null if they can only be read. */
export function FileList({ field, value, place, onSave, onAdded }: { field: FieldDescription; value: ReadCell | undefined; place: CellAddress; onSave: ((value: string[] | null) => void) | null; onAdded: () => void }) {
  const files = filesIn(value);
  const id = useId();
  const [coming, setComing] = useState<readonly { key: number; name: string }[]>([]);
  const [isOver, setOver] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const isComing = coming.length > 0;
  useEffect(() => (isComing ? holdPage() : undefined), [isComing]);
  const add = async (added: readonly File[]): Promise<void> => {
    const waiting = added.map((file, index) => ({ key: Date.now() + index, name: file.name, file }));
    setComing((before) => [...before, ...waiting]);
    const changes = changesOf(place);
    const uploaded: string[] = [];
    // One after the other, so they stand in the cell in the order in which they were chosen.
    for (const { key, name, file } of waiting) {
      const body = new FormData();
      body.append('file', file, name);
      await call('uploadAttachment', { params: { ...place, fieldId: field.id }, body }).then(({ id: fileId }) => { uploaded.push(fileId); onAdded(); }, (error: unknown) => { say(`${name}: ${messageOf(error)}`, { bad: true }); });
      setComing((before) => before.filter((one) => one.key !== key));
    }
    if (uploaded.length === 0) return;
    // All of them together can be undone. The files are saved, so if this can't be asked nothing is lost but that.
    await call('readRecord', { params: place }).then((record) => {
      const before = filesIn(record.fields[field.id] as ReadCell).filter((file) => !uploaded.includes(file.id));
      changes.adopt(tCount(uploaded.length, '{field}, new file', '{field}, {count} new files', { field: field.name }), record, { [field.id]: before.length > 0 ? before : null });
    }, () => {});
  };
  const taken = (event: DragEvent | ClipboardEvent): File[] => [...('dataTransfer' in event ? event.dataTransfer : event.clipboardData).files];
  const drop = {
    onDragOver: (event: DragEvent): void => { if (event.dataTransfer.types.includes('Files') /* no text */) { event.preventDefault(); setOver(true); } },
    onDragLeave: (): void => { setOver(false); },
    onDrop: (event: DragEvent): void => { event.preventDefault(); setOver(false); void add(taken(event)); },
    onPaste: (event: ClipboardEvent): void => { const found = taken(event); if (found.length > 0) { event.preventDefault(); event.stopPropagation(); void add(found); } },
  };
  return (
    <div className={names(styles['files'], isOver && styles['over'])} role="group" aria-label={field.name} {...(onSave ? drop : {})}>
      <ul>
        {files.map((file) => (
          <li key={file.id} className={styles['file']}>
            <button type="button" className={styles['open']} aria-label={t('Open {name}', { name: file.filename })} onClick={() => { setOpen(file.id); }}>
              {shownAs(file) === 'picture' ? <img src={file.url} alt="" loading="lazy" decoding="async" /> : <span>{endingOf(file.filename) || <Icon name="clip" />}</span>}
            </button>
            <p title={file.filename}>{file.filename}</p>
            <small>{sizeText(file.size)}</small>
            {onSave && <span className={styles['remove']}><IconButton icon="cross" label={t('Take out {name}', { name: file.filename })} onClick={() => {
              const left = files.filter((one) => one.id !== file.id).map((one) => one.id);
              onSave(left.length > 0 ? left : null);
            }} /></span>}
          </li>
        ))}
        {coming.map(({ key, name }) => <li key={key} className={styles['file']} role="status"><span className={styles['coming']}><Icon name="upload" /></span><p title={name}>{name}</p><small>{t('Uploading…')}</small></li>)}
      </ul>
      {onSave && (
        <label htmlFor={id} className={styles['add']}><Icon name="upload" /> {t('Add files')}
          <input id={id} type="file" multiple aria-label={t('Add files to {field}', { field: field.name })} onChange={({ target }) => { void add([...target.files ?? []]); target.value = ''; }} />
          <span>{t('or drop them here')}</span>
        </label>
      )}
      {!onSave && files.length === 0 && <span className={styles['none']}>{t('None|files')}</span>}
      {open !== null && files.some((file) => file.id === open) && <Suspense><FileViewer files={files} renew={renewFor({ ...place, fieldId: field.id })} openId={open} onOpen={setOpen} onClose={() => { setOpen(null); }} /></Suspense>}
    </div>
  );
}
