import { t } from '@sharetable/shared';
import { textOf } from '../format.ts';
import type { Look } from '../look.ts';
import { digitsOf } from '../numerals.ts';
import { parseDuration, parseNumber, parsePercent } from '../parse.ts';
import type { CellEditorProps } from '../types.ts';
import { useWritten } from './useWritten.ts';
import type { Read } from './useWritten.ts';
import styles from './Editors.module.css';

/** With all its digits, also those that the format hides. Otherwise opening and saving a cell would round it. */
export function editableNumber(value: number, look: Look): string {
  if (look.as === 'percent') return `${digitsOf(Number((value * 100).toPrecision(15)))}%`;
  if (look.as !== 'duration') return digitsOf(value);
  const shown = textOf(value, look);
  return parseDuration(shown, look.format) === value ? shown : `${value}s`;
}
export function readNumber(text: string, look: Look): Read {
  if (text.trim() === '') return { value: null };
  const value = look.as === 'percent' ? parsePercent(text) : look.as === 'duration' ? parseDuration(text, look.format) : parseNumber(text);
  return value === null ? { problem: look.as === 'duration' ? t('Write a duration like 1:30') : t('This is not a number') } : { value };
}
export function NumberEditor({ field, look, value, start, place, onSave, onClose }: CellEditorProps) {
  const { text, problem, write, onKeyDown, onBlur, onFocus } = useWritten({ old: typeof value === 'number' ? editableNumber(value, look) : '', atRest: typeof value === 'number'
    ? textOf(value, look) : '', field, start, place, onSave, onClose, read: (written) => readNumber(written, look) });
  return (
    <>
      <input className={styles[place === 'cell' ? 'number' : 'input']} aria-label={field.name} aria-invalid={problem ? true : undefined} value={text} autoFocus={place === 'cell'} inputMode="decimal" autoComplete="off"
        onChange={(event) => { write(event.target.value); }} onKeyDown={onKeyDown} onFocus={onFocus} onBlur={onBlur} />
      {problem && <p role="alert" className={styles['problem']}>{problem}</p>}
    </>
  );
}
