import { useEffect, useRef, useState } from 'react';
import { locale, t } from '@sharetable/shared';
import { names } from '../../look/names.ts';
import { Button, IconButton } from '../../parts/Button.tsx';
import { dayAfterKey, weeksOf } from './month.ts';
import styles from './MonthGrid.module.css';

const title = new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat(locale(), { weekday: 'short', timeZone: 'UTC' });
const whole = new Intl.DateTimeFormat(locale(), { dateStyle: 'full', timeZone: 'UTC' });
const dateOf = (day: Temporal.PlainDate): Date => new Date(`${day.toString()}T12:00:00Z`);
/** A month to choose a day from. */
export function MonthGrid({ day, today, onPick, onEmpty }: { day: string | null; today: string; onPick: (day: string) => void; onEmpty: (() => void) | null }) {
  const [at, setAt] = useState(() => Temporal.PlainDate.from(day ?? today));
  const table = useRef<HTMLTableElement>(null);
  const month = at.toPlainYearMonth();
  useEffect(() => { table.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus(); }, [at]);
  const weeks = weeksOf(month);
  return (
    <div className={styles['month']}>
      <div className={styles['head']}>
        <IconButton icon="left" label={t('Month before')} onClick={() => { setAt(at.subtract({ months: 1 })); }} />
        <strong aria-live="polite">{title.format(dateOf(month.toPlainDate({ day: 1 })))}</strong>
        <IconButton icon="right" label={t('Next month')} onClick={() => { setAt(at.add({ months: 1 })); }} />
      </div>
      <table ref={table} role="grid" aria-label={t('Days')} onKeyDown={(event) => { const next = dayAfterKey(at, event.key, event.shiftKey); if (next) { event.preventDefault(); event.stopPropagation(); setAt(next); } }}>
        <thead><tr>{weeks[0]?.map((one) => <th key={one.dayOfWeek} scope="col">{weekday.format(dateOf(one))}</th>)}</tr></thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]?.toString()}>
              {week.map((one) => {
                const text = one.toString();
                return <td key={text} role="gridcell" aria-selected={text === day}><button type="button" tabIndex={one.equals(at) ? 0 : -1} aria-label={whole.format(dateOf(one))} aria-current={text === today ? 'date' : undefined}
                  className={names(one.month !== at.month && styles['other'], text === day && styles['chosen'], text === today && styles['today'])} onClick={() => { onPick(text); }}>{one.day}</button></td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className={styles['foot']}><Button look="quiet" onClick={() => { onPick(today); }}>{t('Today')}</Button>{onEmpty && <Button look="quiet" onClick={onEmpty}>{t('Empty')}</Button>}</div>
    </div>
  );
}
