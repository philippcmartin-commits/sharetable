import type { Series } from './data/chart.ts';
import { paintProps } from './data/paints.ts';
import styles from './Legend.module.css';

/** Which colour is which series. Hidden from screen readers, whose table has the names. */
export const Legend = ({ series, isLines }: { series: readonly Series[]; isLines: boolean }) => (
  <ul aria-hidden="true" className={styles['legend']}>
    {series.map(({ name, paint }, index) => <li key={index} title={name}><i {...paintProps(paint)} className={isLines ? styles['line'] : styles['box']} /><span>{name}</span></li>)}
  </ul>
);
