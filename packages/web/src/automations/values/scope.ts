import { numbersOf, t } from '@sharetable/shared';
import type { AutomationDraft, DraftStep, DraftTrigger, Expression, Id } from '@sharetable/shared';
import { everyStep, findStep, levelsIn } from '../draft/tree.ts';
import type { StepId } from '../draft/tree.ts';
import { NUMBER, TEXT, UNKNOWN, itemOf, listOf, shapeAt } from './shapes.ts';
import type { Base, Part, Shape } from './shapes.ts';

type RepeatStep = Extract<DraftStep, { type: 'repeat' }>;
/** What the settings of one step can use: the trigger, the steps that run before it, and the current entry of the repeating groups around it. */
export interface Scope {
  base: Base; trigger: DraftTrigger; before: readonly DraftStep[]; loops: readonly RepeatStep[];
  /** All steps with the number that stands on their card. */ numbers: ReadonlyMap<StepId, string>; all: ReadonlyMap<StepId, DraftStep>;
}
/** `stepId` null: for the trigger, which can't use anything. */
export function scopeOf(draft: AutomationDraft, stepId: StepId | null, base: Base): Scope {
  const found = stepId === null ? null : findStep(draft, stepId);
  const line = found ? [...found.around, found.step] : [];
  let level: readonly DraftStep[] = draft.steps;
  const before = line.flatMap((step, index) => {
    const earlier = level.slice(0, level.indexOf(step));
    const next = line[index + 1];
    level = levelsIn(step).find(({ steps }) => next !== undefined && steps.includes(next))?.steps ?? [];
    return earlier;
  });
  return {
    base, trigger: draft.trigger, before, loops: (found?.around ?? []).filter((step) => step.type === 'repeat'),
    numbers: numbersOf(draft.steps), all: new Map(everyStep(draft.steps).map((step) => [step.id, step])),
  };
}

export const tableOfTrigger = (trigger: DraftTrigger): Id<'table'> | null => ('tableId' in trigger ? trigger.tableId ?? null : null);
const MOMENT: Shape = { is: 'moment' };
/** What the trigger gives. Its record comes first, with everything in it. */
export function triggerParts(trigger: DraftTrigger): Part[] {
  if (trigger.type === null) return [];
  if (trigger.type === 'schedule') {
    return [{ path: ['schedule', 'plannedFor'], name: t('Planned time'), shape: MOMENT }, { path: ['schedule', 'startedAt'], name: t('Real start'), shape: MOMENT },
      { path: ['schedule', 'next'], name: t('Next planned time'), shape: MOMENT }];
  }
  const said: Part[] = trigger.type === 'commentCreated' || trigger.type === 'reactionAdded' ? [{ path: ['comment', 'text'], name: t('Text of the comment'), shape: TEXT },
    { path: ['comment', 'authorId'], name: t('Who wrote the comment (empty if imported)'), shape: { is: 'person' } }, { path: ['comment', 'isReply'], name: t('It is a reply'), shape: { is: 'yesNo' } }] : [];
  return [
    { path: [], name: t('The record'), shape: { is: 'record', tableId: tableOfTrigger(trigger), has: 'all' } },
    { path: ['actingUser'], name: trigger.type === 'buttonClicked' ? t('Who clicked') : t('Who did it'), shape: { is: 'person', email: true } }, ...said,
    ...(trigger.type === 'reactionAdded' ? [{ path: ['reaction', 'emoji'], name: t('The reaction'), shape: TEXT }] : []),
  ];
}
const SCRIPT: Readonly<Record<string, Shape>> = { string: TEXT, number: NUMBER, boolean: { is: 'yesNo' }, list: listOf(UNKNOWN), object: UNKNOWN };
/** What a finished step gives to later ones. */
export function outputParts(step: DraftStep, scope: Scope, depth = 0): Part[] {
  switch (step.type) {
    case 'createRecord': case 'updateRecord': return [
      { path: [], name: step.type === 'createRecord' ? t('The new record') : t('The changed record'), shape: { is: 'record', tableId: step.tableId ?? null, has: 'all' } },
      ...(step.type === 'createRecord' ? [{ path: ['created'], name: t('It is really new'), shape: { is: 'yesNo' } } satisfies Part] : []),
    ];
    case 'deleteRecord': return [{ path: ['id'], name: t('ID of the deleted record'), shape: { is: 'record', tableId: step.tableId ?? null, has: 'id' } }];
    case 'findRecords': return [{ path: ['records'], name: t('The records found'), shape: listOf({ is: 'record', tableId: step.tableId ?? null, has: 'all' }) }];
    case 'sortList': return [{ path: ['items'], name: t('The sorted list'), shape: listOf(step.list ? itemOf(shapeOf(step.list, scope, depth + 1) ?? UNKNOWN) : UNKNOWN) }];
    case 'runScript': return (step.outputs ?? []).map(({ name, type }) => ({ path: [name], name, shape: SCRIPT[type] ?? UNKNOWN }));
    case 'sendEmail': return [{ path: ['count'], name: t('How many got it'), shape: NUMBER }, { path: ['subject'], name: t('Its subject'), shape: TEXT }];
    case 'notify': return [{ path: ['count'], name: t('How many were told'), shape: NUMBER }, { path: ['text'], name: t('Its text'), shape: TEXT }];
    case 'repeat': return [{ path: ['processed'], name: t('How many it went through'), shape: NUMBER }];
    case 'conditional': return [{ path: ['branch'], name: t('Which branch it took'), shape: NUMBER }];
  }
}
/** One entry of the list that a repeating group goes through. */
export const entryShape = (loop: RepeatStep, scope: Scope, depth = 0): Shape => (loop.items ? itemOf(shapeOf(loop.items, scope, depth + 1) ?? UNKNOWN) : UNKNOWN);

/** The part a path begins with. The longest one, because the record itself has the empty path. */
export const partAt = (parts: readonly Part[], path: readonly string[]): Part | null =>
  parts.filter((part) => part.path.every((key, index) => key === path[index])).toSorted((a, b) => b.path.length - a.path.length)[0] ?? null;
/** Lists of lists of lists: nobody builds that, but a draft from outside could go round in circles. */
const MOST_DEPTH = 20;
/** What kind of value this will be. null: it uses something that isn't there. */
export function shapeOf(expression: Expression, scope: Scope, depth = 0): Shape | null {
  if (depth > MOST_DEPTH) return UNKNOWN;
  const inside = (parts: readonly Part[], path: readonly string[]): Shape | null => { const part = partAt(parts, path); return part && shapeAt(part.shape, path.slice(part.path.length), scope.base); };
  switch (expression.k) {
    case 'value': return Array.isArray(expression.value) ? listOf(TEXT) : { is: typeof expression.value === 'number' ? 'number' : typeof expression.value === 'boolean' ? 'yesNo' : 'text' };
    case 'text': return TEXT;
    case 'ref': {
      if (expression.from === 'trigger') return inside(triggerParts(scope.trigger), expression.path);
      const step = scope.all.get(expression.from);
      return step ? inside(outputParts(step, scope, depth), expression.path) : null;
    }
    case 'item': {
      const loop = scope.all.get(expression.loop);
      return loop?.type === 'repeat' ? shapeAt(entryShape(loop, scope, depth), expression.path, scope.base) : null;
    }
    case 'call': return shapeOfCall(expression, scope, depth);
  }
}
/** The path that the functions "get" and "map" take in pieces. */
export const pathInCall = (args: readonly Expression[]): string[] => args.slice(1).map((arg) => (arg.k === 'value' ? String(arg.value) : ''));
function shapeOfCall({ fn, args }: Extract<Expression, { k: 'call' }>, scope: Scope, depth: number): Shape | null {
  const of = args[0] ? shapeOf(args[0], scope, depth + 1) : UNKNOWN;
  switch (fn) {
    case 'length': return of && NUMBER;
    case 'runTime': case 'runTimeIn': return MOMENT;
    case 'nameOf': case 'toJson': return of && TEXT;
    case 'first': case 'last': return of && (of.is === 'list' ? of.of : of);
    case 'flatten': return of && listOf(itemOf(of));
    case 'upperCase': case 'lowerCase': case 'capitalize': case 'trim': return of && (of.is === 'list' ? listOf(TEXT) : TEXT);
    case 'map': case 'get': return of && shapeAt(fn === 'map' && of.is !== 'list' ? listOf(of) : of, pathInCall(args), scope.base);
  }
}
/** The field whose cell this value is, so that its options, people and dates can be chosen beside it. */
function fieldOf(expression: Expression, scope: Scope): Id<'field'> | null {
  if (expression.k === 'ref' || expression.k === 'item') return fieldAtEnd(expression.path);
  if (expression.k !== 'call') return null;
  if (expression.args[0] && ['first', 'last', 'flatten'].includes(expression.fn)) return fieldOf(expression.args[0], scope);
  return expression.fn === 'map' || expression.fn === 'get' ? fieldAtEnd(pathInCall(expression.args)) : null;
}
function fieldAtEnd(path: readonly string[]): Id<'field'> | null {
  const end = path.findLastIndex((key) => !/^\d+$/.test(key));
  return path[end - 1] === 'cells' ? path[end] as Id<'field'> : null;
}
