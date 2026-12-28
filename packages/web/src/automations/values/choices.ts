import { t } from '@sharetable/shared';
import type { Expression } from '@sharetable/shared';
import { FIELD_ICONS } from '../../fields/fieldTypes.ts';
import type { IconName } from '../../parts/Icon.tsx';
import { STEP_WORDS, TRIGGER_WORDS } from '../steps/stepWords.ts';
import { fits, wantsId } from './fitting.ts';
import type { Target } from './fitting.ts';
import { withHelper } from './changes.ts';
import { entryShape, outputParts, triggerParts } from './scope.ts';
import type { Scope } from './scope.ts';
import { itemOf, partsOf, TEXT } from './shapes.ts';
import type { Part, Shape } from './shapes.ts';

/** One line in the list of values. `value` null: it only leads to others. `inside`: what is in it, worked out when somebody opens it. */
export interface Choice { id: string; name: string; hint: string; icon: IconName; value: Expression | null; fits: boolean; inside: (() => Choice[]) | null }
const SHAPE_ICONS: Readonly<Record<Shape['is'], IconName>> = {
  text: 'text', number: 'number', yesNo: 'checkbox', day: 'calendar', moment: 'clock', file: 'clip', unknown: 'code', option: 'select', person: 'person', record: 'records', list: 'rows',
};
type Along = Extract<Expression, { k: 'ref' | 'item' }>;
const further = (value: Along, path: readonly string[]): Along => ({ ...value, path: [...value.path, ...path] });

/** The places values can come from, the nearest one first: the current entry, the steps before from the last to the first, the trigger, and what is always there. */
export function choicesFor(scope: Scope, target: Target): Choice[] {
  const make = (id: string, name: string, icon: IconName, value: Along, shape: Shape): Choice => {
    const one = itemOf(shape);
    const isWhole = one.is === 'record' && one.has === 'all';
    const inside = insideOf(id, value, shape);
    // In a text a whole record would only be its ID, so there it just leads to its fields.
    if (isWhole && shape.is === 'record' && !wantsId(target)) return { id, name, icon, hint: '', value: null, fits: false, inside };
    return { id, name, icon, hint: '', value: isWhole && wantsId(target) ? further(value, ['id']) : value, fits: fits(shape, target, scope.base), inside };
  };
  const ofPart = (above: string, value: Along, { path, name, shape, field }: Part): Choice => {
    const id = `${above}/${path.join('.')}`;
    return make(id, name, field ? FIELD_ICONS[field.type] : SHAPE_ICONS[shape.is], further(value, path), shape);
  };
  const insideOf = (id: string, value: Along, shape: Shape): (() => Choice[]) | null => {
    if (shape.is === 'list') {
      const parts = partsOf(itemOf(shape), scope.base);
      const count = withHelper(value, { fn: 'length' });
      const last = withHelper(value, { fn: 'last' });
      return () => [
        make(`${id}/first`, t('The first one'), SHAPE_ICONS[shape.of.is], further(value, ['0']), shape.of),
        ...(parts.length === 0 ? [{ id: `${id}/last`, name: t('The last one'), hint: '', icon: SHAPE_ICONS[shape.of.is], value: last, fits: fits(shape.of, target, scope.base), inside: null }] : []),
        { id: `${id}/count`, name: t('How many there are'), hint: '', icon: 'number', value: count, fits: fits({ is: 'number' }, target, scope.base), inside: null },
        // From every entry: the same path without a place in the list.
        ...parts.map(({ path, name, field, shape: of }) => {
          const icon = field ? FIELD_ICONS[field.type] : SHAPE_ICONS[of.is];
          return { ...make(`${id}/each/${path.join('.')}`, name, icon, further(value, path), { is: 'list', of }), hint: t('of all of them') };
        }),
      ];
    }
    const parts = partsOf(shape, scope.base);
    if (parts.length === 0) return null;
    const isWhole = shape.is === 'record' && shape.has === 'all' && !wantsId(target);
    const all: Choice = { id: `${id}/json`, name: t('All of it, as JSON for other programs'), hint: '', icon: 'code', value: withHelper(value, { fn: 'toJson' }),
      fits: fits(TEXT, target, scope.base), inside: null };
    return () => [...parts.map((part) => ofPart(id, value, part)), ...(isWhole ? [all] : [])];
  };
  /** A source with one thing in it leads straight to what is inside of that. */
  const source = (id: string, name: string, hint: string, icon: IconName, value: Along, parts: readonly Part[]): Choice[] => (parts.length === 0 ? []
    : [{ id, name, hint, icon, value: null, fits: false, inside: () => parts.map((part) => ofPart(id, value, part)) }]);

  const loops = scope.loops.toReversed().map((loop) => {
    const one = make(loop.id, t('The current entry'), 'redo', { k: 'item', loop: loop.id, path: [] }, entryShape(loop, scope));
    return { ...one, hint: t('of step {number}', { number: scope.numbers.get(loop.id) ?? '?' }) };
  });
  const steps = scope.before.toReversed().flatMap((step) => source(step.id, t('Step {number}', { number: scope.numbers.get(step.id) ?? '?' }), step.description || STEP_WORDS[step.type].name, STEP_WORDS[step.type].icon,
    { k: 'ref', from: step.id, path: [] }, outputParts(step, scope)));
  const { type } = scope.trigger;
  const start = type === null ? [] : source('trigger', t('Start'), TRIGGER_WORDS[type].name, TRIGGER_WORDS[type].icon, { k: 'ref', from: 'trigger', path: [] }, triggerParts(scope.trigger));
  return [...loops, ...steps, ...start, always(scope, target)];
}
function always({ base }: Scope, target: Target): Choice {
  const plain = (id: string, name: string, icon: IconName, value: Expression, shape: Shape): Choice => ({ id, name, hint: '', icon, value, fits: fits(shape, target, base), inside: null });
  const nameOf = (id: string): Expression => ({ k: 'call', fn: 'nameOf', args: [{ k: 'value', value: id }] });
  return {
    id: 'always', name: t('Time and names'), hint: t('always there'), icon: 'clock', value: null, fits: false, inside: () => [
      plain('now', t('Time of the run'), 'clock', { k: 'call', fn: 'runTime', args: [] }, { is: 'moment' }),
      plain('nowIn', t('Time of the run in {zone}', { zone: base.timeZone.replaceAll('_', ' ') }), 'clock', { k: 'call', fn: 'runTimeIn', args: [{ k: 'value', value: base.timeZone }] }, { is: 'moment' }),
      ...base.tables.map((table): Choice => ({
        ...plain(`name/${table.id}`, t('Name of the table {name}', { name: table.name }), 'table', nameOf(table.id), TEXT),
        inside: () => table.fields.map((field) => plain(`name/${field.id}`, t('Name of the field {name}', { name: field.name }), FIELD_ICONS[field.type], nameOf(field.id), TEXT)),
      })),
    ],
  };
}
/** Something that fits is in it, at most two levels further down. So a source that has nothing to offer here can stand further below. */
export const leadsToFit = (choice: Choice, depth = 2): boolean => choice.fits || (depth > 0 && (choice.inside?.() ?? []).some((one) => leadsToFit(one, depth - 1)));

export interface FoundChoice extends Choice { /** The places above it, for a list that has no order of its own. */ above: string }
const MOST_FOUND = 60;
/** Everything whose name has these words, wherever it is. Fields of linked lists come after what is nearer. */
export function searchChoices(choices: readonly Choice[], text: string): FoundChoice[] {
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found: FoundChoice[] = [];
  let level: FoundChoice[] = choices.map((choice) => ({ ...choice, above: '' }));
  for (let depth = 0; depth < 4 && level.length > 0 && found.length < MOST_FOUND; depth += 1) {
    found.push(...level.filter(({ value, name, hint, above }) => value !== null && words.every((word) => `${above} ${name} ${hint}`.toLowerCase().includes(word))
      && words.some((word) => name.toLowerCase().includes(word))));
    level = level.flatMap((choice) => (choice.inside?.() ?? []).map((one) => ({ ...one, above: [choice.above, choice.name].filter(Boolean).join(' › ') })));
  }
  return found.toSorted((a, b) => Number(b.fits) - Number(a.fits)).slice(0, MOST_FOUND);
}
