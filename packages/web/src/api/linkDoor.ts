import { t } from '@sharetable/shared';
import type { Id, RouteName } from '@sharetable/shared';
import { ApiError } from './ApiError.ts';
import { doorIn } from './door.ts';

/** An interface that somebody opened by link (decision 031). `pass`: what came for the right password. */
interface OpenedLink { secret: string; pass: string | null; /** Something wasn't there, so perhaps the link is over. */ onDoubt: () => void }
const HANDLE = 'by-link-';
const opened = new Map<string, OpenedLink>();
let count = 0;

/**
 * Written in place of the ID of the base and of the interface, which strangers don't get. Everything that shows a page works with it as with any other,
 * and `call.ts` asks the routes for strangers instead. What has no such route is refused here, before anything is sent.
 */
export function enterByLink(link: OpenedLink): Id<'base'> {
  const handle = `${HANDLE}${++count}`;
  opened.set(handle, link);
  return handle as Id<'base'>;
}
export const leaveLink = (handle: string): void => { opened.delete(handle); };
/** Also for a page behind it (`door.ts`). */
export const isByLink = (baseId: string): boolean => baseId.startsWith(HANDLE);

type Params = Record<string, string>;
interface Asked { params?: Params; body?: unknown }
interface Through { name: RouteName; body: Record<string, unknown>; /** The answer as the rest of the app knows it. */ read: (answer: unknown) => unknown }
const asIs = (answer: unknown): unknown => answer;

/** The same question, as a stranger may ask it. null: it isn't about a link. */
export function throughLink(name: RouteName, { params = {}, body }: Asked): Through | null {
  const place = params['baseId'] ?? '';
  if (!isByLink(place)) return null;
  const door = doorIn(place);
  const handle = door?.baseId ?? place;
  const link = opened.get(handle);
  const { tableId, recordId } = params;
  const known = link && { secret: link.secret, ...(link.pass === null ? {} : { pass: link.pass }) };
  const inTable = { ...known, pageId: door?.pageId, ...(door && door.item !== null ? { item: door.item } : {}), tableId };
  const ways: Partial<Record<RouteName, Through>> = {
    readPage: { name: 'viewPage', body: { ...known, pageId: params['pageId'] }, read: (answer) => ({ ...answer as object, baseId: handle, interfaceId: handle }) },
    readPageCode: { name: 'viewCode', body: { ...known, pageId: params['pageId'] }, read: asIs },
    readItem: { name: 'viewItem', body: { ...known, pageId: params['pageId'], item: Number(params['item']), asked: body }, read: asIs },
    listRecords: { name: 'viewRecords', body: { ...inTable, asked: body }, read: asIs },
    readRecord: { name: 'viewRecord', body: { ...inTable, recordId }, read: asIs },
  };
  const way = known && ways[name];
  if (!way) throw new ApiError('notAllowed', t('This isn\'t possible with a link.'));
  return way;
}
/** `call.ts` says so when a link leads to nothing. */
export const doubtLink = (baseId: string): void => { opened.get(doorIn(baseId)?.baseId ?? baseId)?.onDoubt(); };
