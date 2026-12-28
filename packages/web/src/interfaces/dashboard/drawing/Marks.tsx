import { memo } from 'react';
import { paintProps } from './data/paints.ts';
import type { Paint } from './data/paints.ts';
import type { Bar } from './shape/bars.ts';
import { alone, areaPath, barPath, linePath } from './shape/paths.ts';
import type { Point } from './shape/paths.ts';
import styles from './Marks.module.css';

/** Kept while the pointer moves over the chart: there can be thousands. */
export const BarMarks = memo(function BarMarks({ bars, isLying, paintFor }: { bars: readonly Bar[]; isLying: boolean; paintFor: (bar: Bar) => Paint }) {
  return <g className={styles['marks']}>{bars.map((bar) => <path key={`${bar.row} ${bar.series}`} d={barPath(bar, isLying)} {...paintProps(paintFor(bar))} className={styles['bar']} />)}</g>;
});
export interface DrawnLine { paint: Paint; points: (Point | null)[]; /** Where its area ends below. null: only a line. */ below: Point[] | null }
export const LineMarks = memo(function LineMarks({ lines, isStacked }: { lines: readonly DrawnLine[]; isStacked: boolean }) {
  return (
    <g className={styles['marks']}>
      {lines.map(({ paint, points, below }, index) => below && <path key={index} d={areaPath(points, below)} {...paintProps(paint)} className={isStacked ? styles['layer'] : styles['wash']} />)}
      {lines.map(({ paint, points }, index) => (
        <g key={index} {...paintProps(paint)}>
          <path d={linePath(points)} className={styles['line']} />
          {alone(points).map(({ x, y }) => <circle key={x} cx={x} cy={y} r={4} className={styles['dot']} />)}
        </g>
      ))}
    </g>
  );
});
/** Dots on the lines where the pointer is. */
export const Dots = ({ lines, row }: { lines: readonly DrawnLine[]; row: number }) => lines.map(({ paint, points }, index) => {
  const point = points[row];
  return point && <circle key={index} cx={point.x} cy={point.y} r={5} {...paintProps(paint)} className={styles['dot']} />;
});
