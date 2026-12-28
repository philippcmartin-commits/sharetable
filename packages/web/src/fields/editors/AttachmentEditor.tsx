import { useState } from 'react';
import { FileList } from '../../files/FileList.tsx';
import { Popover } from '../../parts/Popover.tsx';
import { homeOf } from '../../state/homes.ts';
import type { CellEditorProps } from '../types.ts';
import styles from './Editors.module.css';

/** Files are saved as soon as they are there, so closing never loses one. */
export function AttachmentEditor({ field, value, place, recordId, onSave, onClose }: CellEditorProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const home = homeOf(field);
  if (!home || !recordId) return null;
  const list = <FileList field={field} value={value} place={{ baseId: home.base.id, tableId: home.table.id, recordId }} onSave={(next) => { onSave(next, 'stay'); }} onAdded={() => {}} />;
  if (place === 'record') return list;
  return <div ref={setAnchor} className={styles['input']}>{anchor && <Popover anchor={anchor} label={field.name} onClose={() => { onClose('stay'); }}><div className={styles['fileList']}>{list}</div></Popover>}</div>;
}
