import { useId, useState } from 'react';
import type { DragEvent } from 'react';
import { names } from '../look/names.ts';
import styles from './FilePicker.module.css';

/** What the window for choosing files shows first. */
const ACCEPTED = { csv: '.csv,.tsv,.txt,text/csv,text/plain', zip: '.zip,application/zip' } as const;

/** A file input with a drop area. Keyboard users choose a file through the input. `many`: several at once. */
export function FilePicker({ label, onFiles, many = false, kind = 'csv', disabled = false, hint }: {
  label: string; onFiles: (files: File[]) => void; many?: boolean; kind?: keyof typeof ACCEPTED; disabled?: boolean; hint: string;
}) {
  const id = useId();
  const [over, setOver] = useState(false);
  const take = (files: File[]): void => { if (files.length > 0) onFiles(many ? files : files.slice(0, 1)); };
  const drop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setOver(false);
    if (disabled) return;
    take([...event.dataTransfer.files]);
  };
  return (
    <div
      className={names(styles['drop'], over && styles['over'])}
      onDragOver={(event) => { if (disabled) return; event.preventDefault(); setOver(true); }}
      onDragLeave={() => { setOver(false); }}
      onDrop={drop}
    >
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="file"
        accept={ACCEPTED[kind]}
        multiple={many}
        disabled={disabled}
        onChange={(event) => {
          const files = [...event.target.files ?? []];
          event.target.value = '';
          take(files);
        }}
      />
      <p className={styles['hint']}>{hint}</p>
    </div>
  );
}
