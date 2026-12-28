import { useEffect, useRef } from 'react';
import { names } from '../../look/names.ts';
import { Icon } from '../../parts/Icon.tsx';
import type { CellEditorProps } from '../types.ts';
import styles from './Editors.module.css';

/** Stars to click, arrows or digits. The same star once more takes the rating away. */
export function RatingEditor({ field, look, value, start, place, onSave, onClose }: CellEditorProps) {
  const now = typeof value === 'number' ? value : 0;
  const most = look.as === 'rating' ? look.max : 5;
  const group = useRef<HTMLDivElement>(null);
  const set = (next: number, after: 'stay' | 'down' = 'stay'): void => { const wanted = Math.min(most, Math.max(0, next)); if (wanted === now) onClose(after); else onSave(wanted === 0 ? null : wanted, after); };
  const isBegun = useRef(false);
  useEffect(() => {
    if (place !== 'cell' || isBegun.current) return;
    isBegun.current = true;
    if (start !== null) { if (/^\d$/.test(start)) set(Number(start)); else onClose('stay'); } else group.current?.focus();
  }); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={group} role="slider" tabIndex={0} aria-label={field.name} aria-valuemin={0} aria-valuemax={most} aria-valuenow={now} className={styles['rating']}
      onKeyDown={(event) => {
        const to = { ArrowRight: now + 1, ArrowUp: now + 1, ArrowLeft: now - 1, ArrowDown: now - 1, Home: 0, End: most, Backspace: 0, Delete: 0 }[event.key] ?? (/^\d$/.test(event.key) ? Number(event.key) : undefined);
        if (to !== undefined) { event.preventDefault(); event.stopPropagation(); set(to); }
        if (place === 'cell' && (event.key === 'Enter' || event.key === 'Escape')) { event.preventDefault(); event.stopPropagation(); onClose(event.key === 'Enter' ? 'down' : 'stay'); }
      }}>
      {Array.from({ length: most }, (_, index) => (
        <span key={index} className={names(index < now && styles['on'])} onClick={() => { set(index + 1 === now ? 0 : index + 1); }}><Icon name="star" size={18} /></span>
      ))}
    </div>
  );
}
