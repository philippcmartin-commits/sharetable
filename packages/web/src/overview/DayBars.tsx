import { t } from '@sharetable/shared';
import type { OverviewActivity } from '@sharetable/shared';
import { changesText, dayText, daysText, daysUntil, numberText } from './figures.ts';
import styles from './DayBars.module.css';

const [WIDTH, HEIGHT, STEP] = [3, 24, 4];

/** How much was changed on each day, as tiny bars. Each base has its own scale: the picture says when something happened, the number beside it how much. */
export function DayBars({ activity }: { activity: OverviewActivity }) {
  const { changesPerDay, today } = activity;
  const most = Math.max(1, ...changesPerDay);
  const days = daysUntil(today, changesPerDay.length);
  const width = changesPerDay.length * STEP - 1;
  return (
    <span className={styles['days']}>
      <svg role="img" aria-label={daysText(activity)} width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`}>
        {changesPerDay.map((count, index) => {
          // Even one change among thousands is to be seen.
          const height = count === 0 ? 1 : Math.max(3, Math.round(count / most * HEIGHT));
          return (
            <g key={days[index]}>
              <title>{t('{day}: {changes}', { day: dayText(days[index] ?? today), changes: changesText(count) })}</title>
              <rect className={styles['reach']} x={index * STEP} y={0} width={STEP} height={HEIGHT} />
              <rect className={count === 0 ? styles['none'] : styles['bar']} x={index * STEP} y={HEIGHT - height} width={WIDTH} height={height} rx={count === 0 ? 0 : 1} />
            </g>
          );
        })}
      </svg>
      <span aria-hidden="true">{numberText(changesPerDay.reduce((sum, count) => sum + count, 0))}</span>
    </span>
  );
}
