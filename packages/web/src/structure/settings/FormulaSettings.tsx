import { t } from '@toastable/shared';
import type { FieldDescription } from '@toastable/shared';
import { nowText } from '../../fields/zones.ts';
import { Select } from '../../parts/Select.tsx';
import type { Around, OptionsOf } from '../field/fieldDraft.ts';
import { FormulaEditor } from './FormulaEditor.tsx';
import type { WrongFormula } from './FormulaEditor.tsx';
import { LinkedSettings } from './LinkedSettings.tsx';
import { ResultFormat } from './ResultFormat.tsx';
import { Setting } from './Setting.tsx';
import { TimeZonePicker } from './TimeZonePicker.tsx';

export const FormulaZone = ({ value, onChange }: { value: string; onChange: (zone: string) => void }) => (
  <Setting label={t('Time zone')} plain hint={`${t('Decides when a day begins and which day a moment belongs to.')} ${nowText(value)}`}><TimeZonePicker value={value} onChange={(zone) => { if (zone) onChange(zone); }} /></Setting>
);
export function FormulaSettings({ fields, options, wrong, onChange }: { /** Without the formula itself. */ fields: readonly FieldDescription[]; options: OptionsOf<'formula'>;
  wrong: WrongFormula | null; onChange: (options: OptionsOf<'formula'>) => void }) {
  return (
    <>
      <FormulaEditor formula={options.formula} fields={fields} wrong={wrong} onChange={(formula) => { onChange({ ...options, formula }); }} />
      <ResultFormat format={options.format} onChange={(format) => { onChange({ ...options, format }); }} />
      <FormulaZone value={options.timeZone} onChange={(timeZone) => { onChange({ ...options, timeZone }); }} />
    </>
  );
}
const READY = [
  ['SUM(values)', t('Sum')], ['AVERAGE(values)', t('Average')], ['MIN(values)', t('Smallest or earliest')], ['MAX(values)', t('Largest or latest')], ['COUNTA(values)', t('How many are filled')],
  ['ARRAYJOIN(values, ", ")', t('All as one text')], ['ARRAYJOIN(ARRAYUNIQUE(values), ", ")', t('All different ones as one text')],
] as const;
export function RollupSettings({ base, table, options, wrong, onChange }: Around & { options: OptionsOf<'rollup'>; wrong: WrongFormula | null; onChange: (options: OptionsOf<'rollup'>) => void }) {
  const ready = READY.find(([formula]) => formula === options.formula)?.[0] ?? '';
  return (
    <>
      <LinkedSettings base={base} table={table} options={options} onChange={onChange} />
      <Setting label={t('Calculate')}>
        <Select<string> label={t('Calculate')} value={ready} options={[...(ready === '' ? [['', t('An own formula')] as const] : []), ...READY]}
          onChange={(formula) => { if (formula !== '') onChange({ ...options, formula }); }} />
      </Setting>
      <FormulaEditor formula={options.formula} fields={null} wrong={wrong} onChange={(formula) => { onChange({ ...options, formula }); }} />
      <ResultFormat format={options.format} onChange={(format) => { onChange({ ...options, format }); }} />
      <FormulaZone value={options.timeZone} onChange={(timeZone) => { onChange({ ...options, timeZone }); }} />
    </>
  );
}
