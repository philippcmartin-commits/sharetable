import { useRef, useState } from 'react';
import type { FocusEvent } from 'react';
import { t } from '@toastable/shared';
import { IconButton } from '../../parts/Button.tsx';
import { Popover } from '../../parts/Popover.tsx';
import { dayText, textOf, timeText } from '../format.ts';
import { clockOf, momentOf, placeOf } from '../moments.ts';
import { parseDay } from '../parse.ts';
import { readDate } from '../readDate.ts';
import type { DateLook } from '../readDate.ts';
import type { CellEditorProps } from '../types.ts';
import { MonthGrid } from './MonthGrid.tsx';
import { useWritten } from './useWritten.ts';
import styles from './Editors.module.css';

/** The last day of a year as the field shows it, so that nobody mixes up day and month. Only if it can be typed like that. */
export function exampleOf(look: DateLook): string {
  const last = '2026-12-31';
  const shown = dayText(last, look.format);
  const day = parseDay(shown, look.format) === last ? shown : last;
  return look.as === 'date' ? day : `${day} ${look.hour12 ? '2:30pm' : '14:30'}`;
}
export function DateEditor({ field, look, value, start, place, onSave, onClose }: CellEditorProps) {
  const kind = look as DateLook;
  const now = typeof value === 'string' ? value : null;
  const clock = now && kind.as === 'dateTime' ? clockOf(now, kind.timeZone) : null;
  const day = clock?.day ?? (kind.as === 'date' ? now : null);
  // In a form that can be read again. "Local" may have words that only the browser knows.
  const format = kind.format === 'local' ? 'iso' : kind.format;
  const old = now === null ? '' : kind.as === 'date' ? dayText(now, format, kind.timeZone) : `${dayText(now, format, kind.timeZone)} ${timeText(now, kind.hour12, kind.timeZone)}`;
  const written = useWritten({ old, atRest: now === null ? '' : textOf(now, kind), field, start, place, onSave, onClose, read: (text) => readDate(text, kind, day, now) });
  const [isOpen, setOpen] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const pick = (next: string): void => {
    setOpen(false); written.drop();
    // The same day again changes nothing, also not the seconds that nobody sees.
    if (next === day) return;
    onSave(kind.as === 'date' ? next : momentOf(next, clock?.time ?? '09:00', kind.timeZone, now), 'stay');
  };
  return (
    <div ref={frame} className={styles['days']}>
      <input className={styles['input']} aria-label={field.name} aria-invalid={written.problem ? true : undefined} value={written.text} autoFocus={place === 'cell'} autoComplete="off"
        placeholder={exampleOf(kind)}
        onChange={(event) => { written.write(event.target.value); }} onKeyDown={(event) => { if (event.altKey && event.key === 'ArrowDown') { event.preventDefault();
          event.stopPropagation(); setOpen(true); } else written.onKeyDown(event); }}
        onFocus={written.onFocus} onBlur={(event: FocusEvent) => { if (!isOpen) written.onBlur(event); }} />
      {kind.as === 'dateTime' && !written.problem && <span className={styles['zone']} title={kind.timeZone.replaceAll('_', ' ')}>{placeOf(kind.timeZone)}</span>}
      <span onPointerDown={(event) => { event.preventDefault(); }}>
        <IconButton icon="calendar" label={t('Calendar for {field} (Alt+Down)', { field: field.name })} tabIndex={-1} aria-expanded={isOpen} onClick={() => { setOpen(true); }} />
      </span>
      {isOpen && frame.current && <Popover anchor={frame.current} label={t('Calendar')} onClose={() => { setOpen(false); }}><MonthGrid day={day} today={Temporal.Now.plainDateISO(kind.as === 'dateTime'
        ? kind.timeZone : undefined).toString()} onPick={pick} onEmpty={now === null ? null : () => { setOpen(false); written.drop(); onSave(null, 'stay'); }} /></Popover>}
      {written.problem && <p role="alert" className={styles['problem']}>{written.problem}</p>}
    </div>
  );
}
