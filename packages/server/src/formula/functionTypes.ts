import type { ResultType } from '@sharetable/shared';
import type { FormulaEnv, FormulaValue } from './values.ts';

/** Type known before anything is calculated. "blank" fits every other type: IF(x, 1, "") is a number. */
export type StaticType = ResultType | 'blank';

/** One function of the formula language. Pure: same arguments and same env, same result. Throws FormulaError. */
export interface FormulaFunction {
  /** Upper case. */ name: string;
  minArgs: number;
  /** null: any number. */ maxArgs: number | null;
  /**
   * "arguments": the common type of those arguments that can be the result (`isResult`), see IF and SWITCH.
   * "items": a number, or a date if all entries are dates, see MAX and MIN.
   */
  result: ResultType | 'blank' | 'arguments' | 'items';
  /** Without it every argument can be. `at` counts from 0. */ isResult?: (at: number, count: number) => boolean;
  /** The value changes without an edit: at midnight (TODAY) or all the time (NOW). */ clock?: 'day' | 'now';
  /** Arguments are evaluated first; an error in one of them is the result. */
  run?: (args: readonly FormulaValue[], env: FormulaEnv) => FormulaValue;
  /** Instead of `run`, for functions that must not evaluate everything, such as IF and ISERROR. */
  runLazy?: (args: readonly (() => FormulaValue)[], env: FormulaEnv) => FormulaValue;
  /** For the editor, for example "ROUND(number, digits)". */ usage: string;
  /** One sentence. */ help: string;
}
