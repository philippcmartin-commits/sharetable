import { shownLook } from '@toastable/shared';
import type { Field, FormQuestion, FormView, Id, QuestionField, StoredCell } from '@toastable/shared';
import type { Gate } from '../gate.ts';
import { nameOf } from '../memory/names.ts';
import type { Reading } from '../memory/stage.ts';
import { checkedCell } from '../records/defaults.ts';
import { hasChoices, isOffered } from './choices.ts';
import type { Plan, Question } from './plan.ts';

export interface FileLimits { mostBytes: number; most: number }
export type PictureAddress = (id: Id<'picture'>) => string;

/** What whoever fills in the form gets to see. `gate` null: a stranger. */
export function viewOf(stage: Reading, plan: Plan, gate: Gate | null, files: FileLimits, addressOf: PictureAddress): FormView {
  const { title, intro, thanks, sendLabel, again, mayPrefill, look } = plan.form;
  return {
    title, intro, thanks, sendLabel, again, mayPrefill, ...(look ? { look: shownLook(look, addressOf) } : {}), timeZone: stage.schema.timeZone,
    questions: plan.questions.map((question) => shownQuestion(stage, question, gate, mayPrefill)),
    files: plan.questions.some(({ field }) => field.type === 'attachment') ? files : { mostBytes: 0, most: 0 },
  };
}

function shownQuestion(stage: Reading, { config, field, showIf, suggested, offer }: Question, gate: Gate | null, mayPrefill: boolean): FormQuestion {
  const { fieldId, required, label, help } = config;
  // The builder wrote another text over the name, so a stranger gets the name only if an address may use it.
  const name = gate || mayPrefill || !label ? field.name : label;
  const begins = shownDefault(stage, { suggested, field, offer }, gate);
  return {
    fieldId, required, help, showIf, ...(label ? { label } : {}), ...(begins === undefined ? {} : { defaultValue: begins }),
    field: { id: field.id, name, type: field.type, options: field.type === 'link' ? { single: field.options.single } : field.options } as QuestionField,
    hasChoices: offer !== null && hasChoices(stage, offer),
  };
}

/** undefined: there is none, or it doesn't fit any more. */
function shownDefault(stage: Reading, { suggested, field, offer }: Pick<Question, 'suggested' | 'field' | 'offer'>, gate: Gate | null): unknown {
  const cell = suggested === undefined || field.type === 'attachment' ? undefined : checkedCell(field, suggested);
  if (cell === undefined || cell === null) return undefined;
  if (field.type === 'link') return offer ? named([cell].flat() as Id<'record'>[], (id) => { const record = isOffered(stage, offer, id) ? stage.record(offer.tableId, id) : undefined; return record && nameOf(stage, record); }) : undefined;
  if (field.type === 'singleUser' || field.type === 'multiUser') return people(stage, field, cell, gate);
  return cell;
}
function people(stage: Reading, field: Field, cell: StoredCell, gate: Gate | null): unknown {
  const found = named([cell].flat() as Id<'user'>[], (id) => (gate?.mayName(id, stage.schema.id) ? stage.context.user(id)?.name : undefined));
  return field.type === 'singleUser' ? found?.[0] : found;
}
function named<T>(ids: readonly T[], nameFor: (id: T) => string | undefined): { id: T; name: string }[] | undefined {
  const found = ids.flatMap((id) => { const name = nameFor(id); return name === undefined ? [] : [{ id, name }]; });
  return found.length > 0 ? found : undefined;
}
