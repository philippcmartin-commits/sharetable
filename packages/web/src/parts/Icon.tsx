import { DRAWINGS } from './drawings.ts';
import type { IconName } from './drawings.ts';

export type { IconName } from './drawings.ts';

/** Decoration next to a word. A button that only has a picture needs a `label` of its own. */
export const Icon = ({ name, size = 16 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={name === 'dots' || name === 'drag' ? 2.2 : 1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={DRAWINGS[name]} />
  </svg>
);
