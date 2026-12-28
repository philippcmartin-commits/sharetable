import { t } from '@sharetable/shared';
import type { ResultFormat as Format } from '@sharetable/shared';
import { Select } from '../../parts/Select.tsx';
import { Clock, DateFormat } from './DateSettings.tsx';
import { Currency, Duration, Precision } from './NumberSettings.tsx';
import { Setting } from './Setting.tsx';

type Kind = Format['type'] | 'none';
const KINDS: [Kind, string][] = [['none', t('As it is')], ['number', t('A number')], ['currency', t('Money')], ['percent', t('Percent')], ['duration', t('A duration')], ['date', t('A date')],
  ['dateTime', t('A date with the time')]];
function first(kind: Kind): Format | null {
  switch (kind) {
    case 'none': return null;
    case 'number': return { type: kind, options: { precision: 0 } };
    case 'currency': return { type: kind, options: { precision: 2, symbol: '€' } };
    case 'percent': return { type: kind, options: { precision: 0 } };
    case 'duration': return { type: kind, options: { format: 'h:mm' } };
    case 'date': return { type: kind, options: { format: 'local' } };
    case 'dateTime': return { type: kind, options: { format: 'local', hour12: false } };
  }
}
/** How the result of a formula or rollup looks. The value stays the same. */
export function ResultFormat({ format, onChange }: { format: Format | null; onChange: (format: Format | null) => void }) {
  return (
    <>
      <Setting label={t('Show the result as')} hint={format ? t('Only counts when the result is of this kind.') : undefined}>
        <Select<Kind> label={t('Show the result as')} value={format?.type ?? 'none'} options={KINDS} onChange={(kind) => { onChange(first(kind)); }} />
      </Setting>
      {format?.type === 'currency' && <Currency symbol={format.options.symbol} onChange={(symbol) => { onChange({ ...format, options: { ...format.options, symbol } }); }} />}
      {(format?.type === 'number' || format?.type === 'percent') && <Precision value={format.options.precision} onChange={(precision) => { onChange({ ...format, options: { precision } }); }} />}
      {format?.type === 'currency' && <Precision value={format.options.precision} onChange={(precision) => { onChange({ ...format, options: { ...format.options, precision } }); }} />}
      {format?.type === 'duration' && <Duration value={format.options.format} onChange={(shown) => { onChange({ ...format, options: { format: shown } }); }} />}
      {format?.type === 'date' && <DateFormat value={format.options.format} onChange={(shown) => { onChange({ ...format, options: { format: shown } }); }} />}
      {format?.type === 'dateTime' && <DateFormat value={format.options.format} onChange={(shown) => { onChange({ ...format, options: { ...format.options, format: shown } }); }} />}
      {format?.type === 'dateTime' && <Clock hour12={format.options.hour12} onChange={(hour12) => { onChange({ ...format, options: { ...format.options, hour12 } }); }} />}
    </>
  );
}
