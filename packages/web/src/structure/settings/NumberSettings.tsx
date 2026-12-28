import { t } from '@sharetable/shared';
import { textOf } from '../../fields/format.ts';
import { Select } from '../../parts/Select.tsx';
import { TextField } from '../../parts/TextField.tsx';
import type { OptionsOf, Settings } from '../field/fieldDraft.ts';
import { Check, Setting } from './Setting.tsx';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;
const EXAMPLE = 1234.5;
type DurationFormat = OptionsOf<'duration'>['format'];
const DURATIONS: [DurationFormat, string][] = [['h:mm', t('1:30 (hours, minutes)')], ['h:mm:ss', t('1:30:00 (with seconds)')], ['h:mm:ss.S', t('1:30:00.0 (with tenths)')]];

export const Precision = ({ value, onChange }: { value: number; onChange: (precision: number) => void }) => (
  <Setting label={t('Decimals')}>
    <Select label={t('Decimals')} value={String(value)} options={DIGITS.map((digits) => [String(digits), `${digits} (${textOf(EXAMPLE, { as: 'number', precision: digits })})`])}
      onChange={(digits) => { onChange(Number(digits)); }} />
  </Setting>
);
export const Currency = ({ symbol, onChange }: { symbol: string; onChange: (symbol: string) => void }) => (
  <TextField label={t('Currency')} value={symbol} maxLength={5} autoComplete="off" hint={t('A sign or a short code such as € or CHF')} onChange={onChange} />
);
export const Duration = ({ value, onChange }: { value: DurationFormat; onChange: (format: DurationFormat) => void }) => (
  <Setting label={t('Shown as')}><Select label={t('Shown as')} value={value} options={DURATIONS} onChange={onChange} /></Setting>
);
/** Numbers, money, percent, durations and stars. */
export function NumberSettings({ draft, onChange }: { draft: Extract<Settings, { type: 'number' | 'currency' | 'percent' | 'duration' | 'rating' }>;
  onChange: (options: typeof draft.options) => void }) {
  switch (draft.type) {
    case 'number': return (
      <>
        <Precision value={draft.options.precision} onChange={(precision) => { onChange({ ...draft.options, precision }); }} />
        <Check checked={draft.options.allowNegative} onChange={(allowNegative) => { onChange({ ...draft.options, allowNegative }); }}>{t('Numbers below zero are allowed')}</Check>
      </>
    );
    case 'currency': return (
      <>
        <Currency symbol={draft.options.symbol} onChange={(symbol) => { onChange({ ...draft.options, symbol }); }} />
        <Precision value={draft.options.precision} onChange={(precision) => { onChange({ ...draft.options, precision }); }} />
      </>
    );
    case 'percent': return <Precision value={draft.options.precision} onChange={(precision) => { onChange({ precision }); }} />;
    case 'duration': return <Duration value={draft.options.format} onChange={(format) => { onChange({ format }); }} />;
    case 'rating': return (
      <Setting label={t('Most stars')}>
        <Select label={t('Most stars')} value={String(draft.options.max)} options={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((max) => [String(max), String(max)])}
          onChange={(max) => { onChange({ max: Number(max) }); }} />
      </Setting>
    );
  }
}
