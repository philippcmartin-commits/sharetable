import type { CellEditorProps } from '../types.ts';
import { useWritten } from './useWritten.ts';
import styles from './Editors.module.css';

/** Enter begins a new line, Ctrl+Enter saves. */
export function LongTextEditor({ field, value, start, place, onSave, onClose }: CellEditorProps) {
  const { text, write, onKeyDown, onBlur } = useWritten({ old: typeof value === 'string' ? value : '', field, start, place, onSave, onClose, manyLines: true, read: (written) => ({ value: written === '' ? null : written }) });
  return (
    <textarea className={place === 'cell' ? styles['large'] : styles['long']} aria-label={field.name} value={text} autoFocus={place === 'cell'} rows={place === 'cell' ? 6 : 4}
      onFocus={({ target }) => { target.setSelectionRange(target.value.length, target.value.length); }} onChange={(event) => { write(event.target.value); }} onKeyDown={onKeyDown} onBlur={onBlur} />
  );
}
