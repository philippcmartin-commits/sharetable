import { useMemo } from 'react';
import { t } from '@sharetable/shared';
import { names } from '../../../look/names.ts';
import { briefText, shortText, valueText } from './data/measure.ts';
import { paintProps } from './data/paints.ts';
import { smallLetters } from './letters.ts';
import { Plot } from './Plot.tsx';
import { rowHints } from './space.ts';
import type { SpaceProps } from './space.ts';
import { pointAt, shareText, sliceAt, slicePath, slicesOf } from './shape/slices.ts';
import type { Circle } from './shape/slices.ts';
import styles from './Round.module.css';

const LARGEST = 260;
/** Letters in the hole are at most this large, in pixels, and small enough to stay in it. */
const CENTRE = 24;
const BETWEEN = 20;
/** Pie and donut. The list beside or below it has every name with its value, so nobody has to compare angles. */
export function Round({ chart, measure, room, label, openerOf }: SpaceProps) {
  const { rows, rowPaints, hasHole, hasTotal } = chart;
  const { circle, isBeside, slices, height, row: line, width, texts, whole, hints, centre } = useMemo(() => {
    const { line: small, width: wide } = smallLetters();
    const row = small + 8;
    const beside = room.width >= 320;
    const list = row * rows.length;
    // Below the circle the list keeps its height, and what doesn't fit is reached by scrolling.
    const size = Math.min(LARGEST, beside ? Math.min(room.height, room.width * 0.45) : Math.min(room.width, Math.max(120, room.height - list - BETWEEN)));
    const values = rows.map(({ values: [value] }) => value ?? 0);
    const outer = size / 2 - 2;
    const inner = hasHole ? outer * 0.64 : 0;
    const total = values.reduce((sum, value) => sum + value, 0);
    const exact = values.map((value) => valueText(value, measure));
    // Names are cut last. What isn't exact here is so in the hint and in the table.
    const brief = values.map((value) => briefText(value, measure));
    const widest = (all: readonly string[]): number => Math.max(...all.map(wide)) * 1.1;
    const isFull = widest(brief) < widest(exact) * 0.8 && widest(rows.map(({ name }) => name)) + widest(exact) > (beside ? room.width - size - BETWEEN : room.width) - 90;
    const text = hasHole && hasTotal ? shortText(total, measure) : '';
    return {
      centre: { text, size: Math.min(CENTRE, (small / 1.35) * ((inner * 1.6) / Math.max(1, wide(text)))) },
      isBeside: beside, row, height: Math.max(room.height, beside ? list : size + BETWEEN + list), width: size, whole: total, slices: slicesOf(values), hints: rowHints(chart, measure),
      circle: { x: size / 2, y: size / 2, outer, inner } satisfies Circle, texts: isFull ? brief : exact,
    };
  }, [chart, measure, rows, room.width, room.height, hasHole, hasTotal]);
  const listTop = isBeside ? Math.max(0, (height - line * rows.length) / 2) : width + BETWEEN;
  // The circle stands in the middle of its place, so what the pointer hits has to be moved as well.
  const shift = { x: isBeside ? 0 : (room.width - width) / 2, y: isBeside ? Math.max(0, (Math.min(height, room.height) - width) / 2) : 0 };
  const shareOf = (index: number): string => shareText(rows[index]?.values[0] ?? 0, whole);
  return (
    <div className={styles['scroll']} data-scroller>
      <Plot
        label={label} count={rows.length} style={{ height }} openerOf={openerOf} hintOf={(index) => ({ ...hints(index), foot: t('{share} of what is shown', { share: shareOf(index) }) })}
        rowAt={({ x, y }) => {
          const isList = isBeside ? x > width + BETWEEN / 2 : y > listTop - BETWEEN / 2;
          const at = Math.floor((y - listTop) / line);
          if (isList) return at >= 0 && at < rows.length ? at : null;
          return sliceAt(circle, slices, { x: x - shift.x, y: y - shift.y });
        }}
        spotOf={(index) => {
          const { from = 0, to = 0 } = slices[index] ?? {};
          const [x = 0, y = 0] = pointAt(circle, (from + to) / 2, (circle.outer + circle.inner) / 2).split(' ').map(Number);
          return { x: x + shift.x, y: y + shift.y };
        }}
      >
        {(shown) => (
          <>
            <svg width={width} height={width} aria-hidden="true" className={styles['circle']} style={{ left: shift.x, top: shift.y }}>
              {whole === 0 && <circle cx={circle.x} cy={circle.y} r={circle.outer - 1} className={styles['nothing']} />}
              <g className={names(styles['slices'], shown !== null && styles['chosen'])}>
                {slices.map((slice, index) => (
                  <path key={index} d={slicePath(circle, slice)} {...paintProps(rowPaints?.[index] ?? 'other')} className={index === shown ? styles['this'] : undefined} />
                ))}
              </g>
              {centre.text !== '' && <text x={circle.x} y={circle.y} dy="0.35em" style={{ fontSize: centre.size }}>{centre.text}</text>}
            </svg>
            <ul aria-hidden="true" className={styles['list']} style={{ top: listTop, left: isBeside ? width + BETWEEN : 0 }}>
              {rows.map(({ name }, index) => (
                <li key={index} className={index === shown ? styles['this'] : undefined} style={{ height: line }}>
                  <i {...paintProps(rowPaints?.[index] ?? 'other')} /><span title={name}>{name}</span><b>{texts[index]}</b><em>{shareOf(index)}</em>
                </li>
              ))}
            </ul>
          </>
        )}
      </Plot>
    </div>
  );
}
