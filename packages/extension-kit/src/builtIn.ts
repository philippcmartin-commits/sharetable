/** What an extension can import besides its own files. The frame brings it along, in this order (`frame/modules.ts`). */
export const BUILT_IN = ['react', 'react/jsx-runtime', '@toastable/extension'] as const;
/** Until 0.6.0. Extensions that were written before still say this. */
export const FORMER_API = '@sharetable/extension';
/** What the translated script tells the frame. `files`: those that the start reaches. `start`: which of them is the start. */
export interface Linked {
  start: number; files: string[];
  /** Where each file begins in the script, so that an error can name file and line. */ lines: number[];
  /** For each file, which name means which file. Below 0: one of `BUILT_IN`, -1 is the first. */ imports: [name: string, index: number][][];
}
