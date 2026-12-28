import type { Copies } from '../data/backups/copies.ts';

/** Looks again each time it is called, and says it only when something is different. */
export function tellCopies(look: () => Copies, tell: (copies: Copies) => void): () => void {
  let last = '';
  return () => {
    const copies = look();
    if (JSON.stringify(copies) === last) return;
    last = JSON.stringify(copies);
    tell(copies);
  };
}
