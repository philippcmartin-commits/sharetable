import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';

const FIRST = 50;
/** A list that can be very long. It shows the first ones, and more when somebody wants them, so the page never stands still. */
export function Portion<T>({ items, className, children }: { items: readonly T[]; className?: string | undefined; children: (item: T) => ReactNode }) {
  const [[from, most], setShown] = useState([0, FIRST]);
  const list = useRef<HTMLUListElement>(null);
  // The button can be gone, and whoever reads goes on with the first new one.
  useEffect(() => { if (from > 0) (list.current?.children[from] as HTMLElement | undefined)?.focus(); }, [from]);
  const next = Math.min(most * 2, items.length - most);
  return (
    <>
      <ul ref={list} className={className}>{items.slice(0, most).map((item, index) => <li key={index} tabIndex={-1}>{children(item)}</li>)}</ul>
      {next > 0 && <div><Button onClick={() => { setShown([most, most + next]); }}>{t('Show {next} more of {left}', { next, left: items.length - most })}</Button></div>}
    </>
  );
}
