import { t } from '@sharetable/shared';
import type { AutomationDraft, DraftStep, Step } from '@sharetable/shared';
import { everyStep, findStep, insertStep, isGroupStep, levelsIn, removeStep, sameLevel, stepsAt, TOP } from './tree.ts';
import type { Level, Place, StepId } from './tree.ts';

const MOST_STEPS = 100;
/** Why a step can't be put here, in a sentence for people. null: it can. The draft is one without the step. */
export function whyNotHere(draft: AutomationDraft, step: DraftStep | Pick<DraftStep, 'type'>, { level, index }: Place): string | null {
  const steps = stepsAt(draft, level);
  if (!steps) return t('This place is not there any more.');
  if (steps.slice(0, index).some(isGroupStep)) return t('Nothing can follow a group. Put it in front of the group, or into it.');
  if (isGroupStep(step) && index < steps.length) return t('A group is always the last step of its level. Add it at the end.');
  if (level.stepId !== null && repeats(step)) {
    const group = findStep(draft, level.stepId);
    if (group && [...group.around, group.step].some(({ type }) => type === 'repeat')) return t('A repeating group can\'t be inside another one.');
  }
  return steps.length >= MOST_STEPS ? t('There can be {number} steps after each other. Take one out first.', { number: MOST_STEPS }) : null;
}
const repeats = (step: DraftStep | Pick<DraftStep, 'type'>): boolean => ('id' in step ? everyStep([step]) : [step]).some(({ type }) => type === 'repeat');

/** The same place once the step is taken out of where it is now. null: the place is inside the step itself. */
function withoutIt(draft: AutomationDraft, id: StepId, { level, index }: Place): Place | null {
  const found = findStep(draft, id);
  if (!found) return null;
  if (level.stepId !== null && everyStep([found.step]).some((step) => step.id === level.stepId)) return null;
  return sameLevel(level, found.place.level) && index > found.place.index ? { level, index: index - 1 } : { level, index };
}
/** For a step that is there already. */
export function whyNotMoved(draft: AutomationDraft, id: StepId, place: Place): string | null {
  const [found, to] = [findStep(draft, id), withoutIt(draft, id, place)];
  if (!found) return t('This step is not there any more.');
  return to ? whyNotHere(removeStep(draft, id), found.step, to) : t('A group can\'t go into itself.');
}
/** The same draft if the step can't go there, or is there. */
export function moveStep(draft: AutomationDraft, id: StepId, place: Place): AutomationDraft {
  const [found, to] = [findStep(draft, id), withoutIt(draft, id, place)];
  if (!found || !to || whyNotMoved(draft, id, place) !== null || isItsPlace(found.place, to)) return draft;
  return insertStep(removeStep(draft, id), found.step, to);
}
const isItsPlace = (now: Place, to: Place): boolean => sameLevel(now.level, to.level) && now.index === to.index;

/** Every place from top to bottom, as they stand on the screen. */
export function everyPlace(draft: AutomationDraft): Place[] {
  const go = (steps: readonly DraftStep[], level: Level): Place[] => [
    ...steps.flatMap((step, index) => [{ level, index }, ...levelsIn(step).flatMap((inside) => go(inside.steps, inside.level))]), { level, index: steps.length },
  ];
  return go(draft.steps, TOP);
}
/** Where this step could go, and where it is now. */
export function placesFor(draft: AutomationDraft, id: StepId): { places: Place[]; now: number } {
  const found = findStep(draft, id);
  if (!found) return { places: [], now: -1 };
  const isBehind = ({ level, index }: Place): boolean => sameLevel(level, found.place.level) && index === found.place.index + 1;
  const places = everyPlace(draft).filter((place) => !isBehind(place) && (isItsPlace(found.place, place) || whyNotMoved(draft, id, place) === null));
  return { places, now: places.findIndex((place) => isItsPlace(found.place, place)) };
}
/** One place up or down, also into groups and out of them. null: there is none. */
export function placeBeside(draft: AutomationDraft, id: StepId, by: 1 | -1): Place | null {
  const { places, now } = placesFor(draft, id);
  return now < 0 ? null : places[now + by] ?? null;
}
/** Steps in this order can be added at this place. `why`: it can't, and this says why. */
export const offeredAt = (draft: AutomationDraft, types: readonly Step['type'][], place: Place): { type: Step['type']; why: string | null }[] =>
  types.map((type) => ({ type, why: whyNotHere(draft, { type }, place) }));
