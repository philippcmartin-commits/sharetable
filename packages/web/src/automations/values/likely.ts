import type { AutomationDraft } from '@sharetable/shared';
import type { Likely } from '../draft/newStep.ts';
import { findStep } from '../draft/tree.ts';
import type { Level } from '../draft/tree.ts';
import { entryShape, scopeOf, tableOfTrigger } from './scope.ts';
import type { Base } from './shapes.ts';

/** The record a new step at this place is most likely about: the current one of the repeating group around it, else the one that started the automation. */
export function likelyAt(draft: AutomationDraft, { stepId }: Level, base: Base): Likely | null {
  const group = stepId === null ? null : findStep(draft, stepId);
  const loop = group ? [...group.around, group.step].findLast((step) => step.type === 'repeat') : undefined;
  if (loop) {
    const entry = entryShape(loop, scopeOf(draft, loop.id, base));
    if (entry.is === 'record' && entry.tableId) return { tableId: entry.tableId, recordId: { k: 'item', loop: loop.id, path: ['id'] } };
    // Going through something else, or through nothing yet: the first record would be changed again and again.
    return null;
  }
  const tableId = tableOfTrigger(draft.trigger);
  return tableId ? { tableId, recordId: { k: 'ref', from: 'trigger', path: ['id'] } } : null;
}
