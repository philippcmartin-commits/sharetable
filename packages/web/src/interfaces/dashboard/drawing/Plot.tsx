import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react';
import { t } from '@sharetable/shared';
import { Hint } from './Hint.tsx';
import type { HintText } from './Hint.tsx';
import type { Point } from './shape/paths.ts';
import { nextRow, scrolledTo } from './shape/pointing.ts';
import styles from './Plot.module.css';

interface PlotProps {
  label: string; count: number;
  /** The row at a place in the plot. */ rowAt: (at: Point) => number | null;
  /** Where the hint for a row points to. */ spotOf: (row: number) => Point;
  hintOf: (row: number) => HintText;
  /** Only for rows that can be opened. */ openerOf: (row: number) => (() => void) | null;
  style?: CSSProperties; children: (row: number | null) => ReactNode;
}
/**
 * The place where one row after the other can be looked at, with a pointer or with the arrow keys. For screen readers it is one control whose value is a row.
 * They have the table as well.
 */
export function Plot({ label, count, rowAt, spotOf, hintOf, openerOf, style, children }: PlotProps) {
  const plot = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<{ row: number; byKey: boolean } | null>(null);
  /** With a finger the first touch only shows the value. */
  const wasShown = useRef<number | null>(null);
  const row = shown && shown.row < count ? shown.row : null;
  const show = (next: number | null, byKey: boolean): void => { setShown((old) => (next === null ? null : old?.row === next && old.byKey === byKey ? old : { row: next, byKey })); };
  const placeOf = ({ clientX, clientY }: MouseEvent): number | null => {
    const box = plot.current?.getBoundingClientRect();
    return box ? rowAt({ x: clientX - box.left, y: clientY - box.top }) : null;
  };
  useEffect(() => {
    if (!shown || shown.byKey) return undefined;
    // What is scrolled is no longer under the pointer.
    const leave = (): void => { setShown(null); };
    addEventListener('scroll', leave, { capture: true, passive: true });
    return () => { removeEventListener('scroll', leave, { capture: true }); };
  }, [shown]);
  const pressed = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape' && row !== null) { event.preventDefault(); event.stopPropagation(); show(null, true); return; }
    if ((event.key === 'Enter' || event.key === ' ') && row !== null) { event.preventDefault(); openerOf(row)?.(); return; }
    const next = nextRow(event.key, row, count);
    if (next === null) return;
    event.preventDefault();
    show(next, true);
    // A long chart scrolls in an element around the plot that says so with `data-scroller`.
    const scroller = plot.current?.closest('[data-scroller]');
    if (scroller) scroller.scrollTop = scrolledTo(spotOf(next).y, scroller.scrollTop, scroller.clientHeight);
  };
  const clicked = (event: MouseEvent): void => {
    const at = placeOf(event);
    const isTouch = (event.nativeEvent as globalThis.PointerEvent).pointerType === 'touch';
    if (at !== null && (!isTouch || wasShown.current === at)) openerOf(at)?.();
  };
  const moved = (event: PointerEvent): void => { show(placeOf(event), false); };
  const text = row === null ? null : hintOf(row);
  const inWindow = (at: number): Point => {
    const [box, { x, y }] = [plot.current?.getBoundingClientRect(), spotOf(at)];
    return { x: (box?.left ?? 0) + x, y: (box?.top ?? 0) + y };
  };
  return (
    <div
      ref={plot} role="slider" tabIndex={0} aria-label={label} aria-valuemin={1} aria-valuemax={count} aria-valuenow={(row ?? 0) + 1}
      aria-valuetext={text ? spoken(text) : t('Arrow keys show the values')}
      className={styles['plot']} style={{ ...style, cursor: row !== null && openerOf(row) ? 'pointer' : 'default' }}
      onPointerDown={(event) => { wasShown.current = row; moved(event); }} onPointerMove={moved}
      onPointerLeave={(event) => { if (event.pointerType !== 'touch' && !shown?.byKey) show(null, false); }}
      onFocus={(event) => { if (row === null && event.currentTarget.matches(':focus-visible')) show(0, true); }} onBlur={() => { show(null, false); }} onKeyDown={pressed} onClick={clicked}
    >
      {children(row)}
      {row !== null && text && <Hint text={text} spot={() => inWindow(row)} />}
    </div>
  );
}
const spoken = ({ title, lines, foot }: HintText): string => [title, lines.map(({ name, value }) => `${name} ${value}`).join(', '), foot].filter(Boolean).join(': ');
