import { MINUTE } from './context.ts';
import type { Accounts } from './context.ts';

/** A signed address stays the same for this long, so that asking for new records doesn't load every picture again. It is good for one to two times as long. */
export const FILE_MS = 10 * MINUTE;
/** A moment further away than any that we give: the clock of the PC was changed. */
export const isAhead = ({ clock }: Pick<Accounts, 'clock'>, until: string, mostMs: number): boolean => { const left = Number(until) - clock().getTime(); return until !== '' && left > 0 && left <= mostMs; };
