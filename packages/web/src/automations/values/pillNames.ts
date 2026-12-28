import { t } from '@sharetable/shared';
import type { Expression, FunctionName } from '@sharetable/shared';
import { fieldIn } from '../../fields/look.ts';
import { STEP_WORDS } from '../steps/stepWords.ts';
import { HELPERS, unwrapped } from './changes.ts';
import { entryShape, outputParts, partAt, pathInCall, shapeOf, triggerParts } from './scope.ts';
import type { Scope } from './scope.ts';
import { partsOf } from './shapes.ts';
import type { Part, Shape } from './shapes.ts';

/** What stands on a pill. `from`: where it comes from, short. `problem`: it can't work, and this says why. */
export interface PillName { from: string; name: string; signs: string[]; problem: string | null }

export function pillName(expression: Expression, scope: Scope): PillName {
  const { value, fns } = unwrapped(expression);
  const { from, name } = named(value, scope);
  // "How many" and "number of letters" are the same function; what is inside says which it is.
  const signs = fns.map((fn, index) => signOf(fn, fns.slice(0, index).reduce((inside: Expression, one) => ({ k: 'call', fn: one, args: [inside] }), value), scope));
  return { from, name, signs, problem: problemOf(value, scope) };
}
/** For a setting that takes a record: which one it is, not that its ID is what gets passed on. */
export function recordName(expression: Expression, scope: Scope): PillName {
  const isId = (expression.k === 'ref' || expression.k === 'item') && expression.path.at(-1) === 'id';
  if (!isId) return pillName(expression, scope);
  const whole = pillName({ ...expression, path: expression.path.slice(0, -1) }, scope);
  return { ...whole, name: expression.k === 'item' && expression.path.length === 1 ? t('the record') : whole.name, problem: problemOf(expression, scope) };
}
/** The same as one text, for screen readers and copying. */
export const pillText = ({ from, name, signs }: PillName): string => `${from ? t('{name}: {text}', { name: from, text: name }) : name}${signs.length > 0 ? ` (${signs.join(', ')})` : ''}`;
function signOf(fn: FunctionName, inside: Expression, scope: Scope): string {
  const shape = shapeOf(inside, scope);
  return (HELPERS.find((one) => one.fn === fn && shape !== null && one.fits(shape)) ?? HELPERS.find((one) => one.fn === fn))?.sign ?? fn;
}

function named(value: Expression, scope: Scope): { from: string; name: string } {
  switch (value.k) {
    case 'ref': {
      if (value.from === 'trigger') return { from: t('Start'), name: along(triggerParts(scope.trigger), value.path, scope) };
      const step = scope.all.get(value.from);
      return step ? { from: t('Step {number}', { number: scope.numbers.get(step.id) ?? '?' }), name: along(outputParts(step, scope), value.path, scope) } : { from: '', name: t('A step that was deleted') };
    }
    case 'item': {
      const loop = scope.all.get(value.loop);
      if (loop?.type !== 'repeat') return { from: '', name: t('A repeating group that was deleted') };
      return { from: t('Current entry'), name: along([{ path: [], name: t('all of it'), shape: entryShape(loop, scope) }], value.path, scope) };
    }
    case 'value': return { from: '', name: value.value === null ? t('nothing') : Array.isArray(value.value) ? value.value.join(', ') : String(value.value) };
    case 'text': return { from: '', name: value.parts.map((part) => pillText(pillName(part, scope))).join('') };
    case 'call': return ofCall(value, scope);
  }
}
/** Of a table or a field. */
const nameIn = ({ base }: Scope, id: string): string | undefined => base.tables.find((one) => one.id === id)?.name ?? fieldIn(base, id as `fld${string}`)?.name;
function ofCall({ fn, args }: Extract<Expression, { k: 'call' }>, scope: Scope): { from: string; name: string } {
  const [first] = args;
  if (fn === 'runTime') return { from: '', name: t('Time of the run') };
  if (fn === 'runTimeIn') return { from: '', name: first?.k === 'value' ? t('Time of the run in {zone}', { zone: String(first.value).replaceAll('_', ' ') }) : t('Time of the run in a time zone') };
  if (fn === 'nameOf') {
    const id = first?.k === 'value' ? String(first.value) : '';
    const name = nameIn(scope, id);
    if (id.startsWith('tbl')) return { from: '', name: name === undefined ? t('Name of the table that was deleted') : t('Name of the table {name}', { name }) };
    return { from: '', name: name === undefined ? t('Name of the field that was deleted') : t('Name of the field {name}', { name }) };
  }
  if (!first) return { from: '', name: fn };
  const inner = pillName(first, scope);
  const shape = shapeOf(first, scope);
  return { from: inner.from, name: [[inner.name, ...inner.signs].join(', '), shape && deeper(shape, pathInCall(args), scope)].filter(Boolean).join(' › ') };
}
const along = (parts: readonly Part[], path: readonly string[], scope: Scope): string => {
  const part = partAt(parts, path);
  if (!part) return t('A value that is gone');
  const rest = path.slice(part.path.length);
  // "Title" says enough for a field of the record that started it.
  if (part.path.length === 0 && rest.length > 0) return deeper(part.shape, rest, scope);
  return [part.name, deeper(part.shape, rest, scope)].filter(Boolean).join(' › ');
};
function deeper(shape: Shape, path: readonly string[], scope: Scope): string {
  const [key] = path;
  if (key === undefined) return '';
  if (shape.is === 'list') {
    if (!/^\d+$/.test(key)) return deeper(shape.of, path, scope);
    return [key === '0' ? t('first|entry') : t('number {number}', { number: Number(key) + 1 }), deeper(shape.of, path.slice(1), scope)].filter(Boolean).join(' › ');
  }
  const part = partAt(partsOf(shape, scope.base), path);
  if (!part) return key === 'cells' ? t('A field that was deleted') : path.join(' › ');
  return [part.name, deeper(part.shape, path.slice(part.path.length), scope)].filter(Boolean).join(' › ');
}

/** Why a value can't work here, in a sentence. null: it can. */
function problemOf(expression: Expression, scope: Scope): string | null {
  switch (expression.k) {
    case 'value': return null;
    case 'text': case 'call': {
      if (expression.k === 'call' && expression.fn === 'nameOf' && expression.args[0]?.k === 'value' && nameIn(scope, String(expression.args[0].value)) === undefined) return GONE;
      const inside = (expression.k === 'text' ? expression.parts : expression.args).map((one) => problemOf(one, scope)).find((one) => one !== null);
      return inside ?? (shapeOf(expression, scope) === null ? GONE : null);
    }
    case 'item': {
      const loop = scope.all.get(expression.loop);
      if (!loop) return t('The repeating group this value came from was deleted. Remove it or choose another one.');
      return scope.loops.some(({ id }) => id === expression.loop) ? shapeOf(expression, scope) === null ? GONE : null : t('The current entry can only be used inside its repeating group.');
    }
    case 'ref': {
      if (expression.from === 'trigger') return shapeOf(expression, scope) === null ? t('What starts this automation doesn\'t give this value any more. Remove it or choose another one.') : null;
      const step = scope.all.get(expression.from);
      if (!step) return t('The step this value came from was deleted. Remove it or choose another one.');
      if (!scope.before.includes(step)) {
        return t('Step {number} ({name}) doesn\'t run before this one, so its value isn\'t known yet.', { number: scope.numbers.get(step.id) ?? '?', name: STEP_WORDS[step.type].name });
      }
      return shapeOf(expression, scope) === null ? GONE : null;
    }
  }
}
const GONE = t('This value isn\'t there any more. Its field or table was deleted or changed. Remove it or choose another one.');
