import { t } from '@toastable/shared';
import type { BaseDescription } from '@toastable/shared';
import { dayText } from '../../fields/format.ts';
import { nowText } from '../../fields/zones.ts';
import { Select } from '../../parts/Select.tsx';
import type { OptionsOf } from '../field/fieldDraft.ts';
import { Setting } from './Setting.tsx';
import { TimeZonePicker } from './TimeZonePicker.tsx';

type Format = OptionsOf<'date'>['format'];
const EXAMPLE = '2026-12-31';
const FORMATS: [Format, string][] = [['local', t('As in your browser')], ['friendly', t('In words')], ['european', t('Day first')], ['us', t('Month first')], ['iso', t('Year first')]];

export const DateFormat = ({ value, onChange }: { value: Format; onChange: (format: Format) => void }) => (
  <Setting label={t('Date is shown')}><Select label={t('Date is shown')} value={value} options={FORMATS.map(([format, name]) => [format, t('{name}: {example}', { name, example: dayText(EXAMPLE, format) })])}
    onChange={onChange} /></Setting>
);
export const Clock = ({ hour12, onChange }: { hour12: boolean; onChange: (hour12: boolean) => void }) => (
  <Setting label={t('Time is shown')}><Select label={t('Time is shown')} value={hour12 ? '12' : '24'} options={[['24', t('24 hours: 14:30')], ['12', t('12 hours: 2:30pm')]]}
    onChange={(hours) => { onChange(hours === '12'); }} /></Setting>
);
/** Which zone counts, in words, and what clocks show there now. */
export const ZoneSetting = ({ base, value, onChange }: { base: BaseDescription; value: string | null; onChange: (zone: string | null) => void }) => (
  <Setting label={t('Time zone')} plain hint={`${t('Everyone sees the time in this zone, wherever they are.')} ${nowText(value ?? base.timeZone)}`}><TimeZonePicker value={value} ofBase={base.timeZone} onChange={onChange} /></Setting>
);
export const DateTimeSettings = ({ base, options, onChange }: { base: BaseDescription; options: OptionsOf<'dateTime'>; onChange: (options: OptionsOf<'dateTime'>) => void }) => (
  <>
    <DateFormat value={options.format} onChange={(format) => { onChange({ ...options, format }); }} />
    <Clock hour12={options.hour12} onChange={(hour12) => { onChange({ ...options, hour12 }); }} />
    <ZoneSetting base={base} value={options.timeZone} onChange={(timeZone) => { onChange({ ...options, timeZone }); }} />
  </>
);
