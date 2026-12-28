import { useMemo } from 'react';
import { axisTexts } from './data/measure.ts';
import { smallLetters } from './letters.ts';
import { BarMarks, Dots, LineMarks } from './Marks.tsx';
import type { DrawnLine } from './Marks.tsx';
import { Plot } from './Plot.tsx';
import type { SpaceProps } from './space.ts';
import { paintFor, rowHints } from './space.ts';
import { barsOf, stacked } from './shape/bars.ts';
import { areApart, cut, labelsBelow } from './shape/labels.ts';
import { nearest, rowAt } from './shape/pointing.ts';
import { axisSteps, rangeOf, scaleOf } from './shape/steps.ts';
import type { StepKind } from './shape/steps.ts';
import styles from './Axes.module.css';

const LONGEST_NAME = 110;
/** With less width, names at the lines would take the room that the lines need. */
const WIDE = 560;

/** Bars that stand, lines and areas: the rows from left to right. */
export function Standing({ chart, measure, room, label, openerOf }: SpaceProps) {
  const { width, height } = room;
  const drawn = useMemo(() => {
    const letters = smallLetters();
    const isBars = chart.shape === 'bar' || chart.shape === 'stackedBar';
    const values = chart.series.map((series) => series.values);
    const isStacked = chart.isSplit && (chart.shape === 'stackedBar' || chart.shape === 'area');
    const parts = isStacked ? stacked(values) : null;
    const kind: StepKind = measure.isWhole ? 'whole' : measure.look.as === 'duration' ? 'time' : 'any';
    const [top, bottom] = [Math.ceil(letters.line / 2), Math.max(letters.line * 2, height - letters.line - 8)];
    const steps = axisSteps(rangeOf(parts ? parts.flat().map(({ to }) => to) : values.flat(), isBars || chart.shape === 'area', kind), Math.min(5, Math.floor((bottom - top) / 34) + 1), kind);
    const texts = axisTexts(steps, measure).map((text) => cut(text, width * 0.35, letters.width));
    const y = scaleOf([steps[0] ?? 0, steps.at(-1) ?? 1], bottom, top);
    const left = Math.max(...texts.map(letters.width)) + 8;
    const spots = (from: number, to: number): number[] => chart.rows.map((_, row) => {
      if (isBars) return from + ((row + 0.5) * (to - from)) / chart.rows.length;
      return chart.rows.length === 1 ? (from + to) / 2 : from + 6 + (row * (to - from - 12)) / (chart.rows.length - 1);
    });
    const linesTo = (right: number): DrawnLine[] => {
      if (isBars) return [];
      const xs = spots(left, right);
      return chart.series.map(({ paint, values: line }, series) => ({
        paint, points: line.map((value, row) => (value === null ? null : { x: xs[row] ?? 0, y: y(parts?.[series]?.[row]?.to ?? value) })),
        below: chart.shape === 'area' ? xs.map((x, row) => ({ x, y: y(parts?.[series]?.[row]?.from ?? 0) })) : null,
      }));
    };
    // Names at the ends of the lines, if they don't touch. The legend stays.
    const names = chart.series.map(({ name }) => cut(name, LONGEST_NAME, letters.width));
    const ends = chart.shape === 'line' && width >= WIDE && names.length > 1 && names.length <= 4 ? linesTo(width).map(({ points }) => points.at(-1)?.y ?? null) : [];
    const isNamed = ends.length > 0 && ends.every((end) => end !== null) && areApart(ends.map(Number), letters.line);
    const right = isNamed ? width - Math.max(...names.map(letters.width)) - 10 : width;
    const step = (right - left) / chart.rows.length;
    const xs = spots(left, right);
    return {
      steps, texts, y, left, right, step, xs, isBars, isStacked, top, bottom, lines: linesTo(right), names: isNamed ? names.map((name, index) => ({ name, y: ends[index] ?? 0 })) : [],
      bars: isBars ? barsOf(values, isStacked, step, y).map((bar) => ({ ...bar, at: bar.at + left })) : [],
      labels: labelsBelow(chart.rows.map(({ short }) => short), xs, { from: Math.min(left, isBars ? left : left - 4), to: width }, letters.width, LONGEST_NAME), hints: rowHints(chart, measure),
      paint: paintFor(chart),
    };
  }, [chart, measure, width, height]);
  const { steps, texts, y, left, right, step, xs, bars, lines, labels, isBars, isStacked, top, bottom, names, hints, paint } = drawn;
  const heights = (row: number): number[] => (isBars ? bars.filter((bar) => bar.row === row).map(({ to, from }) => Math.min(to, from)) : lines.map(({ points }) => points[row]?.y ?? bottom));
  const { length } = chart.rows;
  return (
    <Plot
      label={label} count={length} style={{ height }} openerOf={openerOf} hintOf={hints} spotOf={(row) => ({ x: xs[row] ?? 0, y: Math.min(bottom, ...heights(row)) })}
      rowAt={({ x }) => (x < left - 4 || x > right + 4 ? null : isBars ? rowAt(x - left, step, length) : nearest(x, xs))}
    >
      {(row) => (
        <svg width={width} height={height} aria-hidden="true" className={styles['axes']}>
          {row !== null && isBars && <rect x={left + step * row} y={top} width={step} height={bottom - top} className={styles['band']} />}
          {steps.map((value, index) => (
            <g key={value}>
              <line x1={left} x2={right} y1={sharp(y(value))} y2={sharp(y(value))} className={value === 0 ? styles['zero'] : styles['grid']} />
              <text x={left - 8} y={y(value)} dy="0.35em" className={styles['amount']}>{texts[index]}</text>
            </g>
          ))}
          {row !== null && !isBars && <line x1={sharp(xs[row] ?? 0)} x2={sharp(xs[row] ?? 0)} y1={top} y2={bottom} className={styles['cross']} />}
          {isBars ? <BarMarks bars={bars} isLying={false} paintFor={paint} /> : <LineMarks lines={lines} isStacked={isStacked} />}
          {row !== null && !isBars && <Dots lines={lines} row={row} />}
          {labels.map(({ index, text, x }) => <text key={index} x={x} y={height - 4} className={styles['below']}>{text}</text>)}
          {names.map(({ name, y: end }, index) => <text key={index} x={right + 4} y={end} dy="0.35em">{name}</text>)}
        </svg>
      )}
    </Plot>
  );
}
/** A thin line on whole pixels isn't blurred. */
const sharp = (value: number): number => Math.floor(value) + 0.5;
