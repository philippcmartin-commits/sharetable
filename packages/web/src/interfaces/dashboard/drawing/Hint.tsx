import { useEffect, useLayoutEffect, useRef } from 'react';
import { paintProps } from './data/paints.ts';
import type { Paint } from './data/paints.ts';
import { hintSpot } from './shape/pointing.ts';
import type { Point } from './shape/paths.ts';
import styles from './Hint.module.css';

export interface HintText { title: string; lines: { value: string; name: string; paint: Paint | null }[]; foot?: string }
/** The exact values of one row, above everything else on the screen. `spot`: where it points to, in the window. */
export function Hint({ text: { title, lines, foot }, spot }: { text: HintText; spot: () => Point }) {
  const box = useRef<HTMLDivElement>(null);
  const put = useRef(() => {});
  put.current = () => {
    const open = box.current;
    if (!open) return;
    const { left, top } = hintSpot(spot(), open.getBoundingClientRect(), { width: innerWidth, height: innerHeight });
    open.style.left = `${left}px`;
    open.style.top = `${top}px`;
  };
  useLayoutEffect(() => {
    if (!box.current?.matches(':popover-open')) box.current?.showPopover();
    put.current();
  });
  useEffect(() => {
    const again = (): void => { put.current(); };
    addEventListener('scroll', again, { capture: true, passive: true });
    addEventListener('resize', again);
    return () => { removeEventListener('scroll', again, { capture: true }); removeEventListener('resize', again); };
  }, []);
  return (
    <div ref={box} popover="manual" aria-hidden="true" className={styles['hint']}>
      <p className={styles['title']}>{title}</p>
      <dl>
        {lines.map(({ value, name, paint }, index) => (
          <div key={index}><dt>{paint && <i {...paintProps(paint)} />}<span>{name}</span></dt><dd>{value}</dd></div>
        ))}
      </dl>
      {foot !== undefined && <p className={styles['foot']}>{foot}</p>}
    </div>
  );
}
