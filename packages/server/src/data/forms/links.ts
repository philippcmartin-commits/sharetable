import { AppError, newId } from '@sharetable/shared';
import type { Actor, BodyOf, Cause, Door, FormLinkView, Id, Permission, Scope } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Gate } from '../gate.ts';
import type { Reading } from '../memory/stage.ts';
import { refuseReadOnly } from '../records/request.ts';
import type { RecordStore } from '../records/store.ts';
import { copyOf, readCopy } from './copy.ts';
import type { FormCopy } from './copy.ts';
import { findForm } from './find.ts';
import type { FormId } from './find.ts';
import { addLink, changeLink, deleteLink, formIn, linkIn, linksOf, publishLinkAgain } from './linkRows.ts';
import type { StoredLink } from './linkRows.ts';
import { problemOf } from './openLink.ts';
import { copyToPublish } from './publishing.ts';

export interface LinkContext {
  store: RecordStore; createGate(actor: Actor, door: Door, via: Cause['via']): Gate;
  may(actor: Actor, permission: Permission, scope: Scope): boolean;
  /** Whoever gives out access in the base sees and closes every way in. */ canGrant(actor: Actor, scope: Scope): boolean;
}
interface Asked { actor: Actor; baseId: Id<'base'> }
interface AskedForm extends Asked { formId: FormId }
const missing = (): AppError => new AppError('notFound', 'This does not exist, or you have no access to it');

export function listLinks(context: LinkContext, asked: Asked, formId: FormId | null): FormLinkView[] {
  if (formId) needForm(context, { ...asked, formId });
  return look(context, asked.baseId, (stage) => linksOf(stage.db, asked.baseId, formId).map((link) => shown(stage, link)));
}
function shown(stage: Reading, { form, ...link }: StoredLink): FormLinkView {
  const place = findForm(stage.db, link.formId);
  return { ...link, hasChanges: place !== null && JSON.stringify(copyOf(place, stage.schema)) !== form, problem: problemOf(stage, { ...link, form }) };
}

/** `secretHash`: the secret itself never comes here. `made` is told inside the transaction, for the audit log. */
export function createLink(context: LinkContext, asked: AskedForm, input: BodyOf<'createFormLink'>, secretHash: string, made: (id: Id<'formLink'>) => void): Id<'formLink'> {
  const form = JSON.stringify(copyNow(context, asked));
  const { db, nowMs } = context.store;
  const id = newId('formLink');
  inTransaction(db, () => {
    addLink(db, { id, formId: asked.formId, form, secretHash, userId: publisher(asked.actor), now: new Date(nowMs).toISOString(), ...input });
    made(id);
  });
  return id;
}

/** Another name, or switching it off, is always possible for whoever manages links. All that lets more people in needs what creating it needs. */
export function updateLink(context: LinkContext, asked: AskedForm, id: Id<'formLink'>, changes: BodyOf<'updateFormLink'>): void {
  const { db, nowMs } = context.store;
  const link = needLink(context, asked, id);
  const { publishAgain, ...wanted } = changes;
  const opens = publishAgain || wanted.isOn === true || wanted.expiresAt !== undefined || wanted.mostAnswers !== undefined;
  // Without publishing again the old copy is what strangers get, so that is what this person needs the rights for.
  const copy = opens ? copyNow(context, asked, publishAgain ? null : readCopy(link.form)) : null;
  inTransaction(db, () => {
    changeLink(db, { ...link, ...withoutMissing(wanted) });
    if (publishAgain && copy) publishLinkAgain(db, id, JSON.stringify(copy), publisher(asked.actor), new Date(nowMs).toISOString());
  });
}
const withoutMissing = <T extends object>(changes: T): { [K in keyof T]?: Exclude<T[K], undefined> } =>
  Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)) as { [K in keyof T]?: Exclude<T[K], undefined> };

export function removeLink(context: LinkContext, asked: AskedForm, id: Id<'formLink'>): void {
  const { db } = context.store;
  needLink(context, asked, id);
  inTransaction(db, () => { deleteLink(db, id); });
}

/** The rights through the base count, also for a page: strangers write into the table, not into the interface. */
function copyNow(context: LinkContext, asked: AskedForm, old: FormCopy | null = null): FormCopy {
  const place = findForm(context.store.db, asked.formId);
  if (place?.baseId !== asked.baseId) throw missing();
  const gate = context.createGate(asked.actor, { via: 'base' }, 'app');
  // Whoever can't see the view doesn't learn that it is personal.
  if (place.ownerId !== null && place.ownerId !== gate.userId) throw missing();
  return look(context, asked.baseId, (stage) => copyToPublish(stage, gate, old ? { ...place, form: old.form } : place));
}
function needForm(context: LinkContext, { actor, baseId, formId }: AskedForm): void {
  const form = formIn(context.store.db, baseId, formId);
  const scope: Scope = { level: 'base', id: baseId };
  const manages = context.canGrant(actor, scope);
  if (!form || (!manages && !context.may(actor, 'form.publishLink', scope))) throw missing();
  // Only its owner knows of a personal view. A link that was made before still has to be found by whoever closes it.
  if (form.ownerId !== null && !manages && !(actor.kind === 'user' && actor.userId === form.ownerId)) throw missing();
}
function needLink(context: LinkContext, asked: AskedForm, id: Id<'formLink'>): StoredLink {
  refuseReadOnly(context.createGate(asked.actor, { via: 'base' }, 'app'));
  needForm(context, asked);
  const link = linkIn(context.store.db, asked.baseId, asked.formId, id);
  if (!link) throw missing();
  return link;
}
function publisher(actor: Actor): Id<'user'> {
  if (actor.kind !== 'user') throw new AppError('notAllowed', 'Only a signed-in person can publish a form');
  return actor.userId;
}
function look<T>({ store }: LinkContext, baseId: Id<'base'>, work: (stage: Reading) => T): T {
  const found = store.lookAtBase(baseId);
  if (!found) throw missing();
  try { return work(found.stage); } finally { found.release(); }
}
