import { t } from '@sharetable/shared';
import type { Expression, FunctionName } from '@sharetable/shared';
import { itemOf } from './shapes.ts';
import type { Shape } from './shapes.ts';

type Fits = (shape: Shape) => boolean;
const isList: Fits = ({ is }) => is === 'list';
/** Everything that is a text or is written as one. */
const isWords: Fits = (shape) => ['text', 'option', 'person', 'unknown'].includes(itemOf(shape).is);
/** A function that changes a value, in plain words. `name`: in the menu. `sign`: on the pill, behind the name of the value. */
interface Helper { fn: FunctionName; name: string; sign: string; fits: Fits }
export const HELPERS: readonly Helper[] = [
  { fn: 'first', name: t('Only the first'), sign: t('first|entry'), fits: isList },
  { fn: 'last', name: t('Only the last'), sign: t('last|entry'), fits: isList },
  { fn: 'length', name: t('How many'), sign: t('how many'), fits: isList },
  { fn: 'flatten', name: t('One list without blanks'), sign: t('without blanks'), fits: isList },
  { fn: 'upperCase', name: t('In capital letters'), sign: t('capital letters'), fits: isWords },
  { fn: 'lowerCase', name: t('In small letters'), sign: t('small letters'), fits: isWords },
  { fn: 'capitalize', name: t('First letter as a capital'), sign: t('first letter capital'), fits: isWords },
  { fn: 'trim', name: t('Without blanks around it'), sign: t('trimmed'), fits: isWords },
  { fn: 'length', name: t('Number of letters'), sign: t('number of letters'), fits: ({ is }) => is === 'text' },
  { fn: 'toJson', name: t('Everything in it, as JSON for other programs'), sign: t('as JSON'), fits: () => true },
];
/** Those that make sense for this kind of value. */
export const helpersFor = (shape: Shape): Helper[] => HELPERS.filter(({ fits }) => fits(shape));
export const withHelper = (expression: Expression, { fn }: Pick<Helper, 'fn'>): Expression => ({ k: 'call', fn, args: [expression] });

const CHANGES: ReadonlySet<FunctionName> = new Set(HELPERS.map(({ fn }) => fn));
/** The value without what was done to it, and what was done, the first one first. */
export function unwrapped(expression: Expression): { value: Expression; fns: FunctionName[] } {
  const fns: FunctionName[] = [];
  let value = expression;
  while (value.k === 'call' && CHANGES.has(value.fn) && value.args.length === 1 && value.args[0]) { fns.unshift(value.fn); [value] = value.args as [Expression]; }
  return { value, fns };
}
/** Without the helper at this place. The others stay. */
export function withoutHelper(expression: Expression, at: number): Expression {
  const { value, fns } = unwrapped(expression);
  return fns.toSpliced(at, 1).reduce((inside: Expression, fn) => withHelper(inside, { fn }), value);
}
