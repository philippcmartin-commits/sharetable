import { AppError } from '@sharetable/shared';
import type { Actor, BodyOf, Door, Id, OpenedView, SharedCode, SharedItem, SharedPage, SharedRecord, SharedRecords } from '@sharetable/shared';
import { readAttachment } from '../attachments/read.ts';
import type { OpenFile } from '../attachments/read.ts';
import type { FileContext } from '../attachments/upload.ts';
import { pageCode } from '../extensions/places.ts';
import type { Gate } from '../gate.ts';
import type { PageRequest } from '../pages/building.ts';
import { schemaOf } from '../pages/building.ts';
import { readPage } from '../pages/describe.ts';
import { readItem, tableOfItem } from '../pages/item.ts';
import { listRecords } from '../query/list.ts';
import { readRecord } from '../query/read.ts';
import type { Reads } from '../query/read.ts';
import { cutPage, cutRecord } from './cut.ts';
import { Look, openLink, opensPage, requestOf } from './open.ts';
import type { LinkContext } from './open.ts';
import { linkById } from './rows.ts';
import type { StoredViewLink } from './rows.ts';
import { usedOptions } from './usedOptions.ts';

/*
 * Everything that somebody nobody knows can do with a link: look. Each function works out anew whether the link is open. Whether the secret and the
 * password fit has been checked before.
 */
export interface StrangerContext extends LinkContext { reads: Reads; files: FileContext['files'] }
export interface FilePlace { pageId: Id<'page'>; item: number | undefined; recordId: Id<'record'>; fieldId: Id<'field'>; attachmentId: Id<'attachment'> }
/** Somebody with a link. `link`: as it was when the secret and the password were checked. `from`: tells one address from another and nothing else. */
export interface Stranger { link: StoredViewLink | null; from: string; /** The address of one file on a page, good for a few minutes. */ addressOf(link: StoredViewLink, place: FilePlace): string }
type Where = Pick<FilePlace, 'pageId' | 'item'>;

/** The same words whether there is no such link, or it is off or over, or the password is missing or wrong, or the page isn't one of the link. */
export const closedLink = (): AppError => new AppError('notFound', 'This link is closed, or it needs a password');

/** Read again each time: while a table is loaded, somebody can switch the link off or give it another password. */
function linkNow(context: StrangerContext, { link: proven }: Stranger): StoredViewLink {
  const link = proven && linkById(context.store.db, proven.id);
  if (!link?.isOn || link.passwordHash !== proven?.passwordHash) throw closedLink();
  return link;
}
interface Looking { link: StoredViewLink; request: PageRequest; /** Whether another page can be opened by this link. */ opens(pageId: Id<'page'>): boolean }
/** Only at the page that is asked for: a link can have many, and each costs. */
function looking(context: StrangerContext, stranger: Stranger, pageId: Id<'page'>): Looking {
  const link = linkNow(context, stranger);
  const look = new Look(context, link.interfaceId);
  if (!look.baseId || !opensPage(context, look, link, pageId)) throw closedLink();
  const actor: Actor = { kind: 'viewLink', viewLinkId: link.id, interfaceId: link.interfaceId, pageIds: [pageId], from: stranger.from };
  return { link, request: requestOf(context, actor, look.baseId), opens: (id) => opensPage(context, look, link, id) };
}
const doorTo = ({ pageId, item }: Where): Door => ({ via: 'page', pageId, draft: false, ...(item === undefined ? {} : { item }) });
const placeOf = ({ link }: Looking, pageId: Id<'page'>) => ({ interfaceId: link.interfaceId, pageId });

export function openView(context: StrangerContext, stranger: Stranger): Omit<OpenedView, 'pass'> {
  const link = linkNow(context, stranger);
  const open = openLink(context, new Look(context, link.interfaceId), link);
  if (!open) throw closedLink();
  return open;
}
export async function viewPage(context: StrangerContext, stranger: Stranger, { pageId }: Pick<Where, 'pageId'>): Promise<SharedPage> {
  const before = looking(context, stranger, pageId);
  const used = await usedOptions(before.request, readPage(before.request, placeOf(before, pageId)));
  // That took a moment, in which the link and the page can change.
  const now = looking(context, stranger, pageId);
  return cutPage(readPage(now.request, placeOf(now, pageId)), { used, isLinked: now.opens });
}
/** A table that isn't on the page answers like one that doesn't exist, by its gate. */
async function through(context: StrangerContext, stranger: Stranger, where: Where, tableId: Id<'table'>): Promise<{ gate: Gate; link: StoredViewLink }> {
  if (!looking(context, stranger, where.pageId).request.gateAt(doorTo(where)).table(tableId).permissions.has('record.read')) throw closedLink();
  await context.store.memory.ready(tableId);
  const { request, link } = looking(context, stranger, where.pageId);
  return { gate: request.gateAt(doorTo(where)), link };
}
export async function viewRecords(context: StrangerContext, stranger: Stranger, { pageId, item, tableId, asked }: Pick<BodyOf<'viewRecords'>, 'pageId' | 'item' | 'tableId' | 'asked'>): Promise<SharedRecords> {
  const where = { pageId, item };
  const { gate, link } = await through(context, stranger, where, tableId);
  const { comments: _comments, ...answer } = await listRecords(context.reads, gate, tableId, asked);
  return { ...answer, records: answer.records.map((record) => record && cutRecord(record, (place) => stranger.addressOf(link, { ...where, ...place }))) };
}
export async function viewRecord(context: StrangerContext, stranger: Stranger, { pageId, item, tableId, recordId }: Pick<BodyOf<'viewRecord'>, 'pageId' | 'item' | 'tableId' | 'recordId'>): Promise<SharedRecord> {
  const where = { pageId, item };
  const { gate, link } = await through(context, stranger, where, tableId);
  const { readAt, ...record } = readRecord(context.reads, gate, tableId, recordId);
  return { ...cutRecord(record, (place) => stranger.addressOf(link, { ...where, ...place })), readAt };
}
export async function viewItem(context: StrangerContext, stranger: Stranger, { pageId, item, asked }: Pick<BodyOf<'viewItem'>, 'pageId' | 'item' | 'asked'>): Promise<SharedItem> {
  const before = looking(context, stranger, pageId);
  const place = { ...placeOf(before, pageId), item, draft: false };
  await context.store.memory.ready(tableOfItem(before.request, place));
  return readItem(looking(context, stranger, pageId).request, { ...place, filter: asked.filter });
}
export function viewCode(context: StrangerContext, stranger: Stranger, { pageId }: Pick<Where, 'pageId'>): SharedCode {
  const now = looking(context, stranger, pageId);
  return pageCode(now.request, { ...placeOf(now, pageId), draft: false });
}
/** The address was signed a moment ago, and still everything is checked as if somebody asked for the record. */
export async function viewFile(context: StrangerContext, stranger: Stranger, { pageId, item, recordId, fieldId, attachmentId }: FilePlace): Promise<OpenFile> {
  const { request } = looking(context, stranger, pageId);
  const tableId = schemaOf(request).fields.get(fieldId)?.tableId;
  if (!tableId) throw closedLink();
  const { gate } = await through(context, stranger, { pageId, item }, tableId);
  return readAttachment({ store: context.store, files: context.files }, gate, { tableId, recordId, fieldId, attachmentId });
}
