import { t } from '@sharetable/shared';
import type { Reading } from '../memory/stage.ts';
import { readCopy } from './copy.ts';
import { findForm } from './find.ts';
import type { FormPlace } from './find.ts';
import type { StoredLink } from './linkRows.ts';
import { planOf } from './plan.ts';
import type { Plan } from './plan.ts';

/** What the link says by itself, without a look at the form. */
export function endOf(link: StoredLink, nowMs: number): string | null {
  if (link.expiresAt !== null && Date.parse(link.expiresAt) <= nowMs) return t('Its time is over');
  if (link.mostAnswers !== null && link.answers >= link.mostAnswers) return t('It has all the answers it may have');
  return null;
}
/** Worked out each time and never remembered. So a form that comes back from the trash is open again, and one that lost a field is closed at once. */
export function planOfLink(stage: Reading, link: StoredLink, place: FormPlace | null): { plan: Plan } | { problem: string } {
  if (!place) return { problem: t('The form is in the trash, or it is a page that is not published') };
  if (place.ownerId !== null) return { problem: t('The view is personal now') };
  const copy = readCopy(link.form);
  if (copy?.tableId !== place.tableId) return { problem: t('The form belongs to another table now. Publish it again') };
  const plan = planOf(stage, copy, { by: 'link', copy });
  return plan.lacks ? { problem: t('A question that must be answered lost its field, or the field has another type now. Publish the form again') } : { plan };
}
/** Why nobody can fill it in, for people who manage links. Whoever opens the link never learns the reason. */
export function problemOf(stage: Reading, link: StoredLink): string | null {
  const ended = endOf(link, stage.nowMs);
  if (ended) return ended;
  const found = planOfLink(stage, link, findForm(stage.db, link.formId));
  return 'problem' in found ? found.problem : null;
}
