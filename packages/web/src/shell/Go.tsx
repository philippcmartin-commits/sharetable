import type { ReactNode } from 'react';
import { goTo, pathOf } from '../state/place.ts';
import type { Place } from '../state/place.ts';

/** A link inside the app. With Ctrl or the middle button it opens in a new tab, like any link. */
export const Go = ({ to, children, className, label, current }: { to: Place; children: ReactNode; className?: string | undefined; label?: string; current?: boolean }) => (
  <a href={pathOf(to)} className={className} title={label} aria-label={label} aria-current={current ? 'page' : undefined}
    onClick={(event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      goTo(to);
    }}>{children}</a>
);
