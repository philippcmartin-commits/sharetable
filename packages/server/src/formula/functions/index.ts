import type { FormulaFunction } from '../functionTypes.ts';
import { dateFunctions } from './dates.ts';
import { listFunctions } from './lists.ts';
import { logicFunctions } from './logic.ts';
import { numberFunctions } from './numbers.ts';
import { patternFunctions } from './patterns.ts';
import { roundingFunctions } from './rounding.ts';
import { textFunctions } from './text.ts';
import { totalFunctions } from './totals.ts';

/** Every function of the formula language by its name in capitals. */
export const FUNCTIONS: ReadonlyMap<string, FormulaFunction> = new Map(
  [...textFunctions, ...patternFunctions, ...numberFunctions, ...roundingFunctions, ...totalFunctions, ...logicFunctions, ...listFunctions, ...dateFunctions].map((one) => [one.name, one]),
);
