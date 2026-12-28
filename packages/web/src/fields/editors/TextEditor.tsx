import type { CellEditorProps } from '../types.ts';
import { useWritten } from './useWritten.ts';
import styles from './Editors.module.css';

const KINDS = { url: 'url', email: 'email', phone: 'tel' } as const;
export function TextEditor({ field, value, start, place, onSave, onClose }: CellEditorProps) {
  const { text, write, onKeyDown, onBlur } = useWritten({ old: typeof value === 'string' ? value : '', field, start, place, onSave, onClose, read: (written) => ({ value: written === '' ? null : written }) });
  return <input className={styles['input']} aria-label={field.name} value={text} autoFocus={place === 'cell'} inputMode={KINDS[field.type as keyof typeof KINDS]} autoComplete="off"
    onChange={(event) => { write(event.target.value); }} onKeyDown={onKeyDown} onBlur={onBlur} />;
}
