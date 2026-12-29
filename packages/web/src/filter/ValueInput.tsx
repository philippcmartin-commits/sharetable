import { useContext, useEffect, useRef, useState } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription, FieldDescription, Operand, Operator } from '@toastable/shared';
import { dayZoneOf } from '../fields/zones.ts';
import { digitsOf } from '../fields/numerals.ts';
import { parseNumber } from '../fields/parse.ts';
import { sourceOf, isMany } from './conditions.ts';
import type { ValueKind } from './conditions.ts';
import { DayInput, PeriodInput } from './DateInputs.tsx';
import { FilterFormContext } from './filterForm.ts';
import { PeoplePicker, RecordPicker } from './Pickers.tsx';
import { ChoiceList } from '../parts/ChoiceList.tsx';
import { Select } from '../parts/Select.tsx';
import styles from './ValueInput.module.css';

const listOf = (value: Operand | undefined): string[] => (Array.isArray(value) ? value : typeof value === 'string' ? [value] : []);
/** The right side of a condition. undefined: not given yet. */
export function ValueInput({ base, field, operator, kind, value, mayUseMe, onChange }: {
  base: BaseDescription; field: FieldDescription; operator: Operator; kind: ValueKind; value: Operand | undefined; mayUseMe: boolean; onChange: (value: Operand | undefined) => void;
}) {
  const many = isMany(operator);
  const pick = (ids: readonly string[]): void => { onChange(ids.length === 0 ? undefined : many ? [...ids] : ids.at(-1)); };
  switch (kind) {
    case 'none': return null;
    case 'checkbox': return <Select label={t('Value')} value={value === false ? 'no' : 'yes'} options={[['yes', t('checked')], ['no', t('not checked')]]} onChange={(next) => { onChange(next === 'yes'); }} />;
    case 'day': return <DayInput value={value} timeZone={dayZoneOf(field, base)} onChange={onChange} />;
    case 'period': return <PeriodInput value={value} timeZone={dayZoneOf(field, base)} onChange={onChange} />;
    case 'options': {
      const source = sourceOf(field, base);
      const options = source.type === 'singleSelect' || source.type === 'multiSelect' ? source.options.options : [];
      return <ChoiceList label={t('Options')} many={many} chosen={listOf(value)} choices={options.map(({ id, name, color }) => ({ id, name, hue: color }))} onChange={pick} />;
    }
    case 'people': return <PeoplePicker baseId={base.id} many={many} value={value} mayUseMe={mayUseMe} onChange={onChange} />;
    case 'records': { const source = sourceOf(field, base); return source.type === 'link' ? <RecordPicker base={base} tableId={source.options.tableId} many={many} chosen={listOf(value)} onChange={pick} /> : null; }
    case 'number': return <Written value={typeof value === 'number' ? digitsOf(value) : ''} numeric onWrite={(text) => { onChange(parseNumber(text) ?? undefined); }} />;
    case 'texts': return <Written value={listOf(value).join(', ')} hint={t('Separate with commas')} onWrite={(text) => { pick(text.split(',').map((part) => part.trim()).filter(Boolean)); }} />;
    case 'text': return <Written value={typeof value === 'string' ? value : ''} onWrite={(text) => { onChange(text === '' ? undefined : text); }} />;
  }
}
/** Passes on what is written only after a short rest, so that the list isn't fetched for every letter. In a form at once, because it can be sent at any moment. */
function Written({ value, numeric = false, hint, onWrite }: { value: string; numeric?: boolean; hint?: string; onWrite: (text: string) => void }) {
  const [text, setText] = useState(value);
  const isForm = useContext(FilterFormContext) !== null;
  /** The value that is known here, and whether the next one comes from what was written. Another one, for example after an undo, takes the place of the text. */
  const known = useRef({ value, isOwn: false });
  const write = (next: string): void => { known.current.isOwn = true; onWrite(next); };
  useEffect(() => {
    if (known.current.value === value) return;
    if (!known.current.isOwn) setText(value);
    known.current = { value, isOwn: false };
  }, [value]);
  useEffect(() => {
    if (isForm || text === value) return undefined;
    const timer = setTimeout(() => { write(text); }, 350);
    return () => { clearTimeout(timer); };
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  return <input aria-label={t('Value')} className={styles['input']} value={text} inputMode={numeric ? 'decimal' : undefined} placeholder={hint ?? t('Value')} onChange={(event) => {
    setText(event.target.value); if (isForm) write(event.target.value); }} onBlur={() => { if (!isForm && text !== value) write(text); }} />;
}
