import { memo, useMemo } from 'react';
import { axisTexts, briefText, valueText } from './data/measure.ts';
import { smallLetters } from './letters.ts';
import { BarMarks } from './Marks.tsx';
import { Plot } from './Plot.tsx';
import { paintFor, rowHints } from './space.ts';
import type { SpaceProps } from './space.ts';
import { barsOf, stacked } from './shape/bars.ts';
import { cut } from './shape/labels.ts';
import { rowAt } from './shape/pointing.ts';
import { axisSteps, rangeOf, scaleOf } from './shape/steps.ts';
import type { StepKind } from './shape/steps.ts';
import styles from './Axes.module.css';
import { useRoom } from './useRoom.ts';

const HIGHEST_ROW = 44;
/**
 * Bars that lie, one row below the other, for names that don't fit below standing ones. What has no room is reached by scrolling.
 * Their values stand at their ends. Then an axis would say the same twice, so only stacked ones have one.
 */
export function Lying({ chart, measure, room, label, openerOf }: SpaceProps) {
  // A bar for scrolling takes some of the width.
  const [inner, inside] = useRoom();
  const width = inside?.width ?? room.width;
  const isStacked = chart.isSplit && chart.shape === 'stackedBar';
  const drawn = useMemo(() => {
    const { line, width: wide } = smallLetters();
    const values = chart.series.map((series) => series.values);
    const beside = isStacked ? 1 : values.length;
    const least = beside === 1 ? line + 10 : beside * (line - 1) + 12;
    const below = isStacked ? line + 8 : 0;
    const step = Math.max(least, Math.min(Math.max(least, HIGHEST_ROW), (room.height - below) / chart.rows.length));
    const names = chart.rows.map(({ name }) => cut(name, width * 0.4, wide));
    const left = Math.max(...names.map(wide)) + 10;
    const kind: StepKind = measure.isWhole ? 'whole' : measure.look.as === 'duration' ? 'time' : 'any';
    const parts = isStacked ? stacked(values) : null;
    const range = rangeOf(parts ? parts.flat().map(({ to }) => to) : values.flat(), true, kind);
    const steps = isStacked ? axisSteps(range, Math.min(5, Math.floor((width - left) / 70) + 1), kind) : [...range];
    // All of them exact, or all of them brief.
    const exact = values.map((of) => of.map((value) => valueText(value, measure)));
    /** The widest text on one side of the zero line. */
    const beyond = (texts: readonly string[][], isBelow: boolean): number => (
      Math.max(0, ...texts.flatMap((of, series) => of.map((text, row) => ((values[series]?.[row] ?? 0) < 0 === isBelow ? wide(text) + 6 : 0)))));
    const isLong = beyond(exact, true) + beyond(exact, false) > (width - left) * 0.4;
    const tips = isStacked ? [] : isLong ? values.map((of) => of.map((value) => briefText(value, measure))) : exact;
    const ends = [steps[0] ?? 0, steps.at(-1) ?? 1] as const;
    const texts = isStacked ? axisTexts(steps, measure) : [];
    const x = scaleOf(ends, left + beyond(tips, true), width - (isStacked ? wide(texts.at(-1) ?? '') / 2 + 1 : beyond(tips, false)));
    const bars = barsOf(values, isStacked, step, x);
    const drawnBars = new Map(bars.map((bar) => [`${bar.row} ${bar.series}`, bar]));
    // Zero and nothing have no bar, but a text where the bar would begin.
    const middle = (row: number, series: number): number => step * (row + 0.5) + ((series - (beside - 1) / 2) * step * 0.8) / beside;
    const placed = tips.flatMap((of, series) => of.map((text, row): Tip => {
      const [bar, isBelow] = [drawnBars.get(`${row} ${series}`), (values[series]?.[row] ?? 0) < 0];
      return { text, isBelow, x: (bar?.to ?? x(0)) + (isBelow ? -5 : 5), y: bar ? bar.at + bar.thick / 2 : middle(row, series) };
    }));
    return { step, names, steps, texts, tips: placed, x, below, bars, hints: rowHints(chart, measure), paint: paintFor(chart) };
  }, [chart, measure, width, room.height, isStacked]);
  const { step, names, steps, texts, tips, x, below, bars, hints, paint } = drawn;
  const height = Math.floor(step * chart.rows.length);
  return (
    <div className={styles['lying']}>
      <div className={styles['scroll']} data-scroller>
        <div ref={inner}>
          <Plot
            label={label} count={chart.rows.length} style={{ height }} openerOf={openerOf} hintOf={hints} rowAt={({ y }) => rowAt(y, step, chart.rows.length)}
            spotOf={(row) => ({ x: Math.max(x(0), ...bars.filter((bar) => bar.row === row).map(({ to }) => to)), y: step * (row + 0.5) })}
          >
            {(shown) => (
              <svg width={width} height={height} aria-hidden="true" className={styles['axes']}>
                {shown !== null && <rect x={0} y={step * shown} width={width} height={step} rx={4} className={styles['band']} />}
                {steps.map((value) => (isStacked && value !== 0) && <line key={value} x1={sharp(x(value))} x2={sharp(x(value))} y1={0} y2={height} className={styles['grid']} />)}
                <BarMarks bars={bars} isLying paintFor={paint} />
                <line x1={sharp(x(0))} x2={sharp(x(0))} y1={0} y2={height} className={styles['zero']} />
                {names.map((name, row) => <text key={row} x={0} y={step * (row + 0.5)} dy="0.35em" className={styles['name']}>{name}</text>)}
                <Tips tips={tips} />
              </svg>
            )}
          </Plot>
        </div>
      </div>
      {isStacked && (
        <svg width={width} height={below} aria-hidden="true" className={styles['axes']}>
          {steps.map((value, index) => <text key={value} x={x(value)} y={below - 5} className={styles['below']}>{texts[index]}</text>)}
        </svg>
      )}
    </div>
  );
}
interface Tip { text: string; isBelow: boolean; x: number; y: number }
const Tips = memo(function Tips({ tips }: { tips: readonly Tip[] }) {
  return tips.map(({ text, isBelow, x, y }, index) => <text key={index} x={x} y={y} dy="0.35em" className={isBelow ? styles['amount'] : undefined}>{text}</text>);
});
const sharp = (value: number): number => Math.floor(value) + 0.5;
