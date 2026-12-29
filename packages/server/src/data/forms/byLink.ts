import { AppError, picturesInLook } from '@toastable/shared';
import type { FormChoices, FormFile, FormView, Id } from '@toastable/shared';
import { uploadWaiting } from '../attachments/upload.ts';
import type { FileContext, SentFile } from '../attachments/upload.ts';
import type { OpenFile } from '../attachments/read.ts';
import type { Gate } from '../gate.ts';
import { openPicture } from '../looks/read.ts';
import { pictureIn } from '../looks/rows.ts';
import type { Reading } from '../memory/stage.ts';
import { onceWithin, wasDone } from '../records/idempotency.ts';
import type { RecordStore } from '../records/store.ts';
import { unknownField } from '../records/values.ts';
import type { Sent } from './answers.ts';
import { searchOffer } from './choices.ts';
import { findForm } from './find.ts';
import type { FormPlace } from './find.ts';
import { gateFor, strangerWith, uploadGate } from './gate.ts';
import type { Asking } from './gate.ts';
import { countAnswer, linkById, linkBySecret } from './linkRows.ts';
import type { StoredLink } from './linkRows.ts';
import { endOf, planOfLink } from './openLink.ts';
import type { Plan } from './plan.ts';
import { saveAnswer } from './save.ts';
import { viewOf } from './view.ts';
import type { FileLimits, PictureAddress } from './view.ts';
import { questionTurns } from '../query/turns.ts';

/*
 * Everything here is asked by somebody nobody knows. They have a secret and see one form. `secretHash` is all that comes in of the secret.
 */
type Link = Pick<StoredLink, 'id'>;
interface FoundLink { link: StoredLink; place: FormPlace }
interface OpenedLink { linkId: Id<'formLink'>; form: FormView }
/** Longest text, and most entries of a list, in an answer by link. */
const BY_LINK = { characters: 20_000, entries: 100 };

/** The same words whether there is no such link, or it is off, over, full or broken. */
const closed = (): AppError => new AppError('notFound', 'This form is closed');

/** First only what stands in the row of the link, so that no such link, off, over and full take the same time. */
const findLink = (store: RecordStore, secretHash: string): FoundLink => openOnly(store, linkBySecret(store.db, secretHash));
function openOnly(store: RecordStore, link: StoredLink | null): FoundLink {
  if (!link?.isOn || endOf(link, store.nowMs) !== null) throw closed();
  const place = findForm(store.db, link.formId);
  if (!place || !store.memory.schema(place.baseId)) throw closed();
  return { link, place };
}
function planFor(stage: Reading, link: StoredLink, place: FormPlace): Plan {
  const found = planOfLink(stage, link, place);
  if ('problem' in found) throw closed();
  return found.plan;
}
const look = <T>(store: RecordStore, secretHash: string, work: (stage: Reading, plan: Plan, link: StoredLink) => T): T => lookBehind(store, findLink(store, secretHash), work);
function lookBehind<T>(store: RecordStore, { link, place }: FoundLink, work: (stage: Reading, plan: Plan, link: StoredLink) => T): T {
  const found = store.lookAtBase(place.baseId);
  if (!found) throw closed();
  try { return work(found.stage, planFor(found.stage, link, place), link); } finally { found.release(); }
}

/** `addressFor`: signs the address of a picture for this link. */
export const openByLink = (store: RecordStore, secretHash: string, files: FileLimits, addressFor: (link: Link) => PictureAddress): OpenedLink =>
  look(store, secretHash, (stage, plan, link) => ({ linkId: link.id, form: viewOf(stage, plan, null, files, addressFor(link)) }));

/** The address was signed a moment ago. Still the link has to be open, and the look that it shows has to have the picture. */
export function pictureByLink({ store, files }: Pick<FileContext, 'store' | 'files'>, id: Id<'formLink'>, pictureId: Id<'picture'>): Promise<OpenFile> {
  const found = openOnly(store, linkById(store.db, id));
  if (!lookBehind(store, found, (_, plan) => picturesInLook(plan.form.look).includes(pictureId))) throw closed();
  return openPicture({ files }, pictureIn(store.db, found.place.baseId, pictureId));
}

/** Undoes everything at the end, so that a robot gets the same errors after the same work as everybody else. */
class Discarded extends Error {}
interface Sending {
  secretHash: string; key: string; values: Sent; mostFiles: number;
  /** Called once the link is known to be open. Throws if this is not the time. true: from a robot, so nothing is saved. */ check(link: Link): boolean;
}

/** One answer. `isNew` false: it was here already, or it was thrown away. */
export function sendByLink(store: RecordStore, { secretHash, key, values, mostFiles, check }: Sending): { isNew: boolean } {
  const request = ['sendForm', values];
  const known = linkBySecret(store.db, secretHash);
  // Whoever sent it in time, and heard nothing because of a bad connection, may ask again. By now the link can be full because of just this answer.
  if (known && wasDone(store, asStranger(known), key, request)) return { isNew: false };
  const { link, place } = findLink(store, secretHash);
  const who = asStranger(link);
  const isRobot = look(store, secretHash, () => check(link));
  try {
    return store.transaction(place.baseId, who.cause, (stage) => {
      const plan = planFor(stage, link, place);
      const { repeated } = onceWithin(store, who, { key, request }, () => {
        if (!countAnswer(stage.db, link.id)) throw closed();
        saveAnswer(stage, gateFor(who, plan), plan, { formId: place.id, formLinkId: link.id }, values, { mayName: () => false, most: { ...BY_LINK, files: mostFiles } });
        return true;
      });
      return { isNew: !repeated };
    }, (sent) => {
      if (isRobot) throw new Discarded();
      return sent;
    });
  } catch (error) {
    if (error instanceof Discarded) return { isNew: false };
    throw error;
  }
}
const asStranger = (link: StoredLink): Asking => strangerWith(link.id, link.formId);

export async function searchByLink(store: RecordStore, secretHash: string, { fieldId, search }: { fieldId: Id<'field'>; search: string }, check: (link: Link) => void): Promise<FormChoices> {
  const { link, place } = findLink(store, secretHash);
  const found = store.lookAtBase(place.baseId);
  if (!found) throw closed();
  const { stage, release } = found;
  try {
    const plan = planFor(stage, link, place);
    check(link);
    const offer = plan.questions.find(({ field }) => field.id === fieldId)?.offer;
    if (!offer) throw unknownField(['fieldId']);
    return await searchOffer(stage, offer, search, questionTurns({ kind: 'formLink', formLinkId: link.id, formId: link.formId }));
  } finally { release(); }
}

/** One file that waits until the form is sent. The link is looked at before the first byte and again when the file is here. */
export async function uploadByLink(context: FileContext, secretHash: string, fieldId: Id<'field'>, file: () => Promise<SentFile>): Promise<FormFile> {
  const { tableId } = findLink(context.store, secretHash).place;
  const gateNow = (): Gate => look(context.store, secretHash, (_, plan, link) => uploadGate(asStranger(link), plan));
  const { id, filename, size } = await uploadWaiting(context, gateNow, { tableId, fieldId }, file);
  return { id, filename, size };
}
/** Before an upload is counted against any limit. */
export function needOpenLink(store: RecordStore, secretHash: string): void { look(store, secretHash, () => {}); }
