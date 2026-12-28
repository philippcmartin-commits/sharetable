import { useState } from 'react';
import type { DragEvent } from 'react';
import { t, tCount } from '@sharetable/shared';
import { sizeText } from '../../files/fileKinds.ts';
import { names } from '../../look/names.ts';
import { Button, IconButton } from '../../parts/Button.tsx';
import { Icon } from '../../parts/Icon.tsx';
import type { AddedFile } from './answers.ts';
import styles from './FilesInput.module.css';

export interface FilesProps {
  files: readonly AddedFile[]; label: string; /** 0: not known here. */ mostBytes: number; ids: { id: string; 'aria-describedby': string | undefined; 'aria-invalid': true | undefined };
  onAdd: (files: readonly File[]) => void; onTakeOut: (key: string) => void; onTryAgain: (key: string) => void;
}
/** Files for one question: how far each one is, and a way to take it out again. */
export function FilesInput({ files, label, mostBytes, ids, onAdd, onTakeOut, onTryAgain }: FilesProps) {
  const [isOver, setOver] = useState(false);
  const drop = {
    onDragOver: (event: DragEvent): void => { if (event.dataTransfer.types.includes('Files' /* no text */)) { event.preventDefault(); setOver(true); } },
    onDragLeave: (): void => { setOver(false); },
    onDrop: (event: DragEvent): void => { event.preventDefault(); setOver(false); onAdd([...event.dataTransfer.files]); },
  };
  return (
    <div className={names(styles['files'], isOver && styles['over'])} {...drop}>
      <label className={styles['add']}>
        <Icon name="upload" /><span>{t('Add files')}</span>{mostBytes > 0 && <small>{t('Up to {size} each', { size: sizeText(mostBytes) })}</small>}
        <input {...ids} type="file" multiple aria-label={t('Add files to {name}', { name: label })} onChange={({ target }) => { onAdd([...target.files ?? []]); target.value = ''; }} />
      </label>
      {files.length > 0 && (
        <ul>
          {files.map((file) => (
            <li key={file.key}>
              <p title={file.name}>{file.name}</p>
              <div className={styles['state']}>
                {file.problem !== null ? <span className={styles['bad']}>{file.problem}</span>
                  : file.id !== null ? <span>{sizeText(file.size)}</span>
                    : <><progress max={1} value={file.share} aria-label={t('{name} is being sent', { name: file.name })} /><span>{Math.floor(file.share * 100)} %</span></>}
              </div>
              {file.problem !== null && <Button look="quiet" onClick={() => { onTryAgain(file.key); }}>{t('Try again')}</Button>}
              <IconButton icon="cross" label={t('Take out {name}', { name: file.name })} onClick={() => { onTakeOut(file.key); }} />
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="unseen">{files.length > 0 && files.every(({ id }) => id !== null) ? tCount(files.length, '1 file is here', '{count} files are here') : ''}</p>
    </div>
  );
}
