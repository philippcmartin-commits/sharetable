/** Why something can't be done, for somebody who tells it in other words (`guide/reasons.ts`). */
type Why = 'portUsed' | 'busy' | 'full' | 'doesNotRun' | 'doesNotStart' | 'wentBack' | 'notDecided' | 'sameVersion' | 'elsewhere' | 'folderNotEmpty'
  | 'tablesUnknown' | 'tablesMissing' | 'tablesDamaged' | 'inUse' | 'stillBroken' | 'fullForCopy'
  | 'dataPath' | 'dataInProgram' | 'dataOnNetwork' | 'dataInCloud' | 'dataIsFile' | 'dataClosed' | 'dataIsCopy';
export class Refusal extends Error { readonly why: Why; constructor(why: Why, message: string) { super(message); this.why = why; } }

/** What went wrong without stopping the rest: it doesn't start by itself, others may read a folder, there is no entry in the menu, or none on the desktop. */
export type Trouble = 'autostart' | 'readable' | 'menu' | 'desktop';
export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
