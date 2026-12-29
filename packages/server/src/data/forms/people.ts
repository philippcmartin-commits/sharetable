import { AppError, pictureAddress } from '@toastable/shared';
import type { Actor, BodyOf, Cause, Door, FormChoices, FormFile, FormSent, FormView, Id, Permission, Scope } from '@toastable/shared';
import { uploadWaiting } from '../attachments/upload.ts';
import type { FileContext, SentFile } from '../attachments/upload.ts';
import type { Gate } from '../gate.ts';
import type { Reading } from '../memory/stage.ts';
import type { ReadBudget } from '../query/budget.ts';
import { questionTurns } from '../query/turns.ts';
import { onceWithin } from '../records/idempotency.ts';
import { refuseReadOnly } from '../records/request.ts';
import { Sight } from '../records/sight.ts';
import { unknownField } from '../records/values.ts';
import { isReadableInFull } from '../structure/reach.ts';
import { MOST_CHOICES, searchOffer } from './choices.ts';
import { findForm, isPageId } from './find.ts';
import type { FormId, FormPlace } from './find.ts';
import { gateFor, uploadGate } from './gate.ts';
import { planOf } from './plan.ts';
import type { Plan, Way } from './plan.ts';
import { saveAnswer } from './save.ts';
import { viewOf } from './view.ts';
import type { FileLimits } from './view.ts';

/** Forms for people who are signed in: of the base, and of an interface. */
export interface FormContext extends FileContext {
  createGate(actor: Actor, door: Door, via: Cause['via']): Gate;
  may(actor: Actor, permission: Permission, scope: Scope): boolean;
  budget: ReadBudget;
}
interface Asked { actor: Actor; baseId: Id<'base'>; formId: FormId; /** The page as it is being built. */ draft?: boolean }
interface Open { place: FormPlace; gate: Gate; way: Way }

const missing = (): AppError => new AppError('notFound', 'This form does not exist, or you have no access to it');
const MOST_FILES = 100;

/** The form, if this person may fill it in. What they can't know of answers like what doesn't exist. */
function openForm(context: FormContext, { actor, baseId, formId, draft = false }: Asked): Open {
  const place = findForm(context.store.db, formId, draft);
  if (place?.baseId !== baseId) throw missing();
  const gate = context.createGate(actor, isPageId(formId) ? { via: 'page', pageId: formId, draft } : { via: 'base' }, 'form');
  const { permissions } = gate.table(place.tableId);
  if (place.interfaceId) {
    const scope: Scope = { level: 'interface', id: place.interfaceId };
    if (!context.may(actor, 'record.read', scope) || (draft && !context.may(actor, 'interface.edit', scope))) throw missing();
  } else if (draft || !permissions.has('record.read') || (place.ownerId !== null && place.ownerId !== gate.userId)) throw missing();
  if (!permissions.has('record.create')) throw new AppError('notAllowed', 'You cannot add records with this form');
  return { place, gate, way: { by: 'person', gate, onPage: place.interfaceId !== null, mayFilterBy: filtersFor(context, actor, place, draft), isDecided: place.interfaceId !== null && !draft } };
}
/**
 * Which records a filter offers tells what is in the fields it reads. Whoever published a page decided that. Nobody has decided it for
 * a view, or for a page that is only being built.
 */
function filtersFor({ store, createGate }: FormContext, actor: Actor, place: FormPlace, draft: boolean): (id: Id<'field'>) => boolean {
  if (place.interfaceId && !draft) return () => true;
  const base = createGate(actor, { via: 'base' }, 'form');
  return (id) => { const schema = store.memory.schema(place.baseId); return schema !== null && isReadableInFull(base, schema, id); };
}
function look<T>({ store }: FormContext, { place, way }: Open, work: (stage: Reading, plan: Plan) => T): T {
  const found = store.lookAtBase(place.baseId);
  if (!found) throw missing();
  try { return work(found.stage, planOf(found.stage, place, way)); } finally { found.release(); }
}

export function readForm(context: FormContext, asked: Asked): FormView {
  const open = openForm(context, asked);
  const files: FileLimits = { mostBytes: context.limits().fileBytes, most: MOST_FILES };
  return look(context, open, (stage, plan) => viewOf(stage, plan, open.gate, files, (id) => pictureAddress(asked.baseId, id)));
}

/** Saves the answers as one record. Always the published page. The same key again gives the same answer. */
export function submitForm(context: FormContext, asked: Omit<Asked, 'draft'>, { key, values }: BodyOf<'submitForm'>): FormSent {
  const { store } = context;
  const { place, gate, way } = openForm(context, asked);
  refuseReadOnly(gate);
  return store.transaction(place.baseId, { ...gate.cause, via: 'form' }, (stage) => {
    const plan = planOf(stage, place, way);
    const mayName = (id: Id<'user'>): boolean => gate.mayName(id, place.baseId);
    return onceWithin(store, gate, { key, request: ['submitForm', place.id, values] }, () => saveAnswer(stage, gateFor(gate, plan), plan, { formId: place.id }, values, { mayName })).answer;
  }, (id, stage) => {
    // On a page nobody sees a record because they made it.
    const record = stage.record(place.tableId, id);
    return { recordId: record && new Sight(stage, gate).row(record) ? id : null };
  });
}

export async function searchFormChoices(context: FormContext, asked: Omit<Asked, 'draft'>, { fieldId, search }: BodyOf<'searchFormChoices'>): Promise<FormChoices> {
  const open = openForm(context, asked);
  const base = context.store.lookAtBase(open.place.baseId);
  if (!base) throw missing();
  const { stage, release } = base;
  try {
    const offer = planOf(stage, open.place, open.way).questions.find(({ field }) => field.id === fieldId)?.offer;
    if (!offer) throw unknownField(['fieldId']);
    context.budget.mustAllow(open.gate, offer.tableId, MOST_CHOICES);
    if (!new Sight(stage, open.gate).linkNames(offer.tableId)) return { choices: [], more: false };
    const found = await searchOffer(stage, offer, search, questionTurns(open.gate.actor));
    context.budget.take(open.gate, offer.tableId, found.choices.length);
    return found;
  } finally { release(); }
}

/** One file that waits until the form is sent. */
export async function uploadForForm(context: FormContext, asked: Omit<Asked, 'draft'>, fieldId: Id<'field'>, file: () => Promise<SentFile>): Promise<FormFile> {
  const tableId = findForm(context.store.db, asked.formId)?.tableId;
  if (!tableId) throw missing();
  /** Again when the file is here, because an upload takes time. */
  const gateNow = (): Gate => {
    const open = openForm(context, asked);
    return look(context, open, (_, plan) => uploadGate(open.gate, plan));
  };
  const { id, filename, size } = await uploadWaiting(context, gateNow, { tableId, fieldId }, file);
  return { id, filename, size };
}
