import { useContext } from 'react';
import { t } from '@sharetable/shared';
import type { DateOperand, DateRange, Operand } from '@sharetable/shared';
import { Select } from '../parts/Select.tsx';
import { WrittenInput } from '../parts/WrittenInput.tsx';
import { FilterFormContext } from './filterForm.ts';
import styles from './ValueInput.module.css';

type Day = DateOperand['mode'];
type Period = DateRange['mode'];
const DAYS: [Day, string][] = [
  ['today', t('today')], ['tomorrow', t('tomorrow')], ['yesterday', t('yesterday')], ['oneWeekAgo', t('one week ago')], ['oneWeekFromNow', t('one week from now')],
  ['oneMonthAgo', t('one month ago')], ['oneMonthFromNow', t('one month from now')],
  ['daysAgo', t('days ago')], ['daysFromNow', t('days from now')], ['exactDate', t('an exact date')],
];
const PERIODS: [Period, string][] = [
  ['thisWeek', t('this week')], ['thisMonth', t('this month')], ['thisYear', t('this year')], ['pastWeek', t('the past week')], ['pastMonth', t('the past month')], ['pastYear', t('the past year')],
  ['nextWeek', t('the next week')], ['nextMonth', t('the next month')], ['nextYear', t('the next year')], ['pastDays', t('the past days')], ['nextDays', t('the next days')],
];
const modeOf = (value: Operand | undefined): string | null => (typeof value === 'object' && 'mode' in value ? value.mode : null);
const daysOf = (value: Operand | undefined): number => (typeof value === 'object' && 'days' in value ? value.days : 7);
interface Props { value: Operand | undefined; timeZone: string; onChange: (value: Operand | undefined) => void }

export function DayInput({ value, timeZone, onChange }: Props) {
  const mode = (modeOf(value) ?? 'today') as Day;
  // In a view the last date stays until there is another one. A form has to know that there is none.
  const isForm = useContext(FilterFormContext) !== null;
  const zone = typeof value === 'object' && 'timeZone' in value ? value.timeZone : timeZone;
  const make = (next: Day, days: number): Operand => {
    if (next === 'daysAgo' || next === 'daysFromNow') return { mode: next, days, timeZone: zone };
    return next === 'exactDate' ? { mode: next, date: Temporal.Now.plainDateISO(zone).toString(), timeZone: zone } : { mode: next, timeZone: zone };
  };
  return (
    <div className={styles['pair']}>
      {(mode === 'daysAgo' || mode === 'daysFromNow') && <Days value={daysOf(value)} least={0} onChange={(days) => { onChange(make(mode, days)); }} />}
      <Select label={t('Day')} value={mode} options={DAYS} onChange={(next) => { onChange(make(next, daysOf(value))); }} />
      {typeof value === 'object' && 'mode' in value && value.mode === 'exactDate' && (
        <WrittenInput type="date" aria-label={t('Date')} className={styles['input']} value={value.date} onWrite={(target) => { if (target.value || isForm) onChange({ mode: 'exactDate', date: target.value, timeZone: zone }); }} />
      )}
    </div>
  );
}
export function PeriodInput({ value, timeZone, onChange }: Props) {
  const mode = (modeOf(value) ?? 'thisWeek') as Period;
  const make = (next: Period, days: number): Operand => (next === 'pastDays' || next === 'nextDays' ? { mode: next, days, timeZone } : { mode: next, timeZone });
  return (
    <div className={styles['pair']}>
      <Select label={t('Period')} value={mode} options={PERIODS} onChange={(next) => { onChange(make(next, Math.max(1, daysOf(value)))); }} />
      {(mode === 'pastDays' || mode === 'nextDays') && <Days value={daysOf(value)} least={1} onChange={(days) => { onChange(make(mode, days)); }} />}
    </div>
  );
}
function Days({ value, least, onChange }: { value: number; least: number; onChange: (days: number) => void }) {
  const isForm = useContext(FilterFormContext) !== null;
  return <WrittenInput type="number" aria-label={t('Number of days')} className={`${styles['input']} ${styles['short']}`} min={least} max={36_500} value={Number.isNaN(value) ? '' : String(value)}
    onWrite={(target) => { if (isForm || (target.value !== '' && target.validity.valid)) onChange(target.valueAsNumber); }} />;
}
