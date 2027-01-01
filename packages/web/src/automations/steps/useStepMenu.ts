import { t } from '@toastable/shared';
import type { AutomationDraft, DraftStep } from '@toastable/shared';
import { sayWithUndo } from '../../drafts/sayWithUndo.ts';
import type { MenuItem } from '../../parts/Menu.tsx';
import { say } from '../../parts/Toasts.tsx';
import { copyStep } from '../draft/newStep.ts';
import { moveStep, placeBeside, placesFor, whyNotHere } from '../draft/places.ts';
import { closedKinds } from '../draft/closedKinds.ts';
import { NEEDS_RIGHT, guardedIn } from '../draft/guarded.ts';
import { COPIED_WITHOUT_SECRETS, whyGoneForGood, withoutLockedSecrets } from '../draft/scripts.ts';
import { findStep, insertStep, removeStep } from '../draft/tree.ts';
import type { Place, StepId } from '../draft/tree.ts';
import { useEditing } from '../editing.ts';
import { copied } from './copied.ts';
import { STEP_WORDS } from './stepWords.ts';

const behind = (draft: AutomationDraft, id: StepId): Place | null => { const place = findStep(draft, id)?.place; return place ? { ...place, index: place.index + 1 } : null; };
const nameOf = (step: DraftStep): string => step.description || STEP_WORDS[step.type].name;
/** Everything that can be done with a whole step, for its menu and its keys. */
export function useStepMenu() {
  const { base, open, state: { view: { lockedScripts } }, draft, chosen, choose, ask } = useEditing();
  const closed = closedKinds(base);
  const whyClosed = (step: DraftStep): string | null => { const kind = guardedIn(closed, step); return kind && NEEDS_RIGHT[kind]; };
  const whyGone = (step: DraftStep): string | null => whyGoneForGood(step, closed, lockedScripts);
  const mine = (step: DraftStep): DraftStep => findStep(withoutLockedSecrets(draft, lockedScripts), step.id)?.step ?? step;
  const move = (step: DraftStep, by: 1 | -1): void => {
    const place = placeBeside(open.draft, step.id, by);
    if (place) open.change((now) => moveStep(now, step.id, place), t('moving a step'));
  };
  const remove = (step: DraftStep): void => {
    const why = whyGone(step);
    if (why !== null) ask({ kind: 'loseStep', name: nameOf(step), why, isEmail: guardedIn(closed, step) === 'sendEmail', run: () => { removeNow(step, true); } }); else removeNow(step, false);
  };
  const removeNow = (step: DraftStep, isForGood: boolean): void => {
    const cards = [...document.querySelectorAll<HTMLElement>('[data-card]')].map(({ dataset }) => dataset['card']);
    const above = cards[cards.indexOf(step.id) - 1];
    open.change((now) => removeStep(now, step.id), t('deleting a step'));
    if (chosen !== null && chosen !== 'trigger' && !findStep(open.draft, chosen)) choose(null);
    // Its card had the focus, or the menu on it.
    requestAnimationFrame(() => { if (document.activeElement === document.body) document.querySelector<HTMLElement>(`[data-card="${above ?? 'trigger'}"]`)?.focus(); });
    const text = t('"{name}" was deleted.', { name: nameOf(step) });
    if (isForGood) say(text, { topic: 'step' }); else sayWithUndo(text, open, { topic: 'step' });
  };
  const copy = (step: DraftStep): void => {
    const own = mine(step);
    copied.set(own);
    say([t('Copied. Choose "Paste" where a step can be added.'), ...(own === step ? [] : [COPIED_WITHOUT_SECRETS])].join(' '), { topic: 'step' });
  };
  const duplicate = (step: DraftStep, place: Place): void => {
    const own = mine(step);
    add(copyStep(own), place, t('duplicating a step'));
    if (own !== step) say(COPIED_WITHOUT_SECRETS, { topic: 'step' });
  };
  const add = (step: DraftStep, place: Place, label: string): void => { open.change((now) => insertStep(now, step, place), label); choose(step.id); };
  const itemsFor = (step: DraftStep): MenuItem[] => {
    const place = behind(draft, step.id);
    return [
      { label: t('Test this step'), icon: 'play', onSelect: () => { ask({ kind: 'test', stepId: step.id }); } },
      { label: t('Move up'), icon: 'arrowUp', hint: 'Alt+↑', line: true, onSelect: () => { move(step, -1); }, why: placeBeside(draft, step.id, -1) ? undefined : t('There is no place above.') },
      { label: t('Move down'), icon: 'arrowDown', hint: 'Alt+↓', onSelect: () => { move(step, 1); }, why: placeBeside(draft, step.id, 1) ? undefined : t('There is no place below.') },
      { label: t('Move to…'), icon: 'right', onSelect: () => { ask({ kind: 'move', stepId: step.id }); }, why: placesFor(draft, step.id).places.length > 1 ? undefined : t('There is no other place.') },
      { label: t('Copy'), icon: 'copy', line: true, onSelect: () => { copy(step); } },
      { label: t('Duplicate below'), icon: 'plus', onSelect: () => { if (place) duplicate(step, place); }, why: whyClosed(step) ?? (place && whyNotHere(draft, step, place)) ?? undefined },
      { label: t('Delete'), icon: 'trash', danger: true, line: true, onSelect: () => { remove(step); } },
    ];
  };
  return { itemsFor, move, remove, copy, add, whyClosed, whyGone, closed };
}
