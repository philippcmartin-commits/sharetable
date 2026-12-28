import { memo } from 'react';
import type { Tick } from './scales.ts';
import styles from './Timeline.module.css';

interface Props { upper: readonly Tick[]; lower: readonly Tick[]; origin: number; width: number }
/** Months and days, or years and quarters, above the bars. For the eye only: each bar says its dates itself. */
export const TimeHead = memo(function TimeHead({ upper, lower, origin, width }: Props) {
  return (
    <div className={styles['head']} aria-hidden="true">
      {[upper, lower].map((line, index) => (
        <div key={index}>
          {line.map(({ from, to, label }) => <span key={from} style={{ left: (from - origin) * width, width: (to - from) * width }}><b>{label}</b></span>)}
        </div>
      ))}
    </div>
  );
});
