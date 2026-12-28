import { useRef, useState } from 'react';
import type { FocusEvent } from 'react';
import { t } from '@sharetable/shared';
import { IconButton } from '../../parts/Button.tsx';
import { Popover } from '../../parts/Popover.tsx';
import { dayText, textOf, timeText } from '../format.ts';
import type { Look } from '../look.ts';
import { clockOf, momentOf } from '../moments.ts';
import { parseDay, parseTime } from '../parse.ts';
import type { CellEditorProps } from '../types.ts';
import { MonthGrid } from './MonthGrid.tsx';
import { useWritten } from './useWritten.ts';
import type { Read } from './useWritten.ts';
import styles from './Editors.module.css';

type DateLook = Extract<Look, { as: 'date' | 'dateTime' }>;
const HAS_TIME = /^(.*\S)\s+(\d{1,2}(?:[:.]\d{2}\s*(?:[ap]\.?m?\.?)?|\s*[ap]\.?m\.?))$/i;
/** "25/12/2026", and with a time zone also "25/12/2026 14:30" or only the time. `day`: what counts if only a time is written. */
export function readDate(text: string, look: DateLook, day: string | null): Read {
  if (text.trim() === '') return { value: null };
  if (look.as === 'date') { const found = parseDay(text, look.format); return found ? { value: found } : { problem: t('This is not a date') }; }
  const today = Temporal.Now.plainDateISO(look.timeZone);
  const parts = HAS_TIME.exec(text.trim());
  const lone = parts ? null : /[:apm]/i.test(text) && !/[a-z]{3}/i.test(text) ? parseTime(text) : null;
  const wanted = parts ? parseDay(parts[1] ?? '', look.format, today) : lone ? day ?? today.toString() : parseDay(text, look.format, today);
  const time = parts ? parseTime(parts[2] ?? '') : lone ?? '00:00';
  const moment = wanted && time ? momentOf(wanted, time, look.timeZone) : null;
  return moment ? { value: moment } : { problem: t('This is not a date and time') };
}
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
  const written = useWritten({ old, atRest: now === null ? '' : textOf(now, kind), field, start, place, onSave, onClose, read: (text) => readDate(text, kind, day) });
  const [isOpen, setOpen] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const pick = (next: string): void => {
    setOpen(false); written.drop();
    onSave(kind.as === 'date' ? next : momentOf(next, clock?.time ?? '09:00', kind.timeZone), 'stay');
  };
  return (
    <div ref={frame} className={styles['days']}>
      <input className={styles['input']} aria-label={field.name} aria-invalid={written.problem ? true : undefined} value={written.text} autoFocus={place === 'cell'} autoComplete="off"
        placeholder={exampleOf(kind)}
        onChange={(event) => { written.write(event.target.value); }} onKeyDown={(event) => { if (event.altKey && event.key === 'ArrowDown') { event.preventDefault();
          event.stopPropagation(); setOpen(true); } else written.onKeyDown(event); }}
        onFocus={written.onFocus} onBlur={(event: FocusEvent) => { if (!isOpen) written.onBlur(event); }} />
      <span onPointerDown={(event) => { event.preventDefault(); }}>
        <IconButton icon="calendar" label={t('Calendar for {field} (Alt+Down)', { field: field.name })} tabIndex={-1} aria-expanded={isOpen} onClick={() => { setOpen(true); }} />
      </span>
      {isOpen && frame.current && <Popover anchor={frame.current} label={t('Calendar')} onClose={() => { setOpen(false); }}><MonthGrid day={day} today={Temporal.Now.plainDateISO(kind.as === 'dateTime'
        ? kind.timeZone : undefined).toString()} onPick={pick} onEmpty={now === null ? null : () => { setOpen(false); written.drop(); onSave(null, 'stay'); }} /></Popover>}
      {written.problem && <p role="alert" className={styles['problem']}>{written.problem}</p>}
    </div>
  );
}
