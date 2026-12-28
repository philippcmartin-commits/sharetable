import type { CellEditorProps } from '../types.ts';
import styles from './Editors.module.css';

export function CheckboxEditor({ field, value, place, onSave, onClose }: CellEditorProps) {
  return (
    <span className={styles['check']}>
      <input type="checkbox" aria-label={field.name} checked={value === true} autoFocus={place === 'cell'} onChange={(event) => { onSave(event.target.checked ? true : null, 'stay'); }}
        onKeyDown={(event) => { if (place === 'cell' && (event.key === 'Escape' || event.key === 'Enter')) { event.stopPropagation(); event.preventDefault(); onClose(event.key === 'Enter' ? 'down' : 'stay'); } }} />
    </span>
  );
}
