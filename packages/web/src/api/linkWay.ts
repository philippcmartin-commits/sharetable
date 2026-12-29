import { t } from '@toastable/shared';
import type { ApiRecord, Id, RouteName, SharedChange, SharedChoices, SharedRecord, SharedRecords } from '@toastable/shared';
import { ApiError } from './ApiError.ts';
import { doorIn } from './door.ts';
import { HANDLE, setLinkWay } from './linkDoor.ts';
import type { Asked, Through } from './linkDoor.ts';
import { LinkVersions } from './linkVersions.ts';

/** An interface that somebody opened by link (decision 031). `pass`: what came for the right password. */
interface OpenedLink { secret: string; pass: string | null; /** Something wasn't there, so perhaps the link is over. */ onDoubt: () => void; /** Something was changed here, and other places can show it, too. */ onWritten?: () => void }
const opened = new Map<string, OpenedLink & { versions: LinkVersions }>();
let count = 0;

/**
 * Written in place of the ID of the base and of the interface, which strangers don't get. Everything that shows a page works with it as with any other,
 * and `call.ts` asks the routes for strangers instead. What has no such route is refused here, before anything is sent. Whoever writes sends as many
 * records with a request as `mostAtOnce` says.
 */
export function enterByLink(link: OpenedLink): Id<'base'> {
  const handle = `${HANDLE}${++count}`;
  // The same object, because what came for the password can change.
  opened.set(handle, Object.assign(link, { versions: new LinkVersions() }));
  return handle as Id<'base'>;
}
export const leaveLink = (handle: string): void => { opened.delete(handle); };

const asIs = (answer: unknown): unknown => answer;
type Write = { records: { id?: string; fields: Record<string, unknown>; ifRevision?: number }[]; convertText?: boolean } | { ids: string[] };

/** null: strangers have no such question. */
function through(name: RouteName, { params = {}, body }: Asked): Through | null {
  const place = params['baseId'] ?? '';
  const door = doorIn(place);
  const handle = door?.baseId ?? place;
  const link = opened.get(handle);
  const { tableId, recordId } = params;
  const known = link && { secret: link.secret, ...(link.pass === null ? {} : { pass: link.pass }) };
  const part = `${door?.pageId} ${door?.item ?? ''}`; // no text
  const inTable = { ...known, pageId: door?.pageId, ...(door && door.item !== null ? { item: door.item } : {}), tableId };
  const versions = link?.versions ?? new LinkVersions();
  const numbered = (record: SharedRecord): ApiRecord => versions.numbered(record, part);
  /** One that the page doesn't show any more is missing in the answer, as everywhere. */
  const written = (answer: unknown): unknown => { const { record, readAt } = answer as SharedChange; link?.onWritten?.(); return { records: record ? [versions.numbered(record, part)] : [], readAt }; };
  const ways: Partial<Record<RouteName, Through>> = {
    readPage: { name: 'viewPage', body: { ...known, pageId: params['pageId'] }, read: (answer) => ({ ...answer as object, baseId: handle, interfaceId: handle }) },
    readPageCode: { name: 'viewCode', body: { ...known, pageId: params['pageId'] }, read: asIs },
    readItem: { name: 'viewItem', body: { ...known, pageId: params['pageId'], item: Number(params['item']), asked: body }, read: asIs },
    listRecords: { name: 'viewRecords', body: { ...inTable, asked: body }, read: (answer) => {
      const list = answer as SharedRecords;
      return { ...list, records: list.records.map((record) => record && versions.numbered(record, part)) };
    } },
    readRecord: { name: 'viewRecord', body: { ...inTable, recordId }, read: (answer) => numbered(answer as SharedRecord) },
    ...writing(name, body as Write, { inTable, written, onWritten: () => { link?.onWritten?.(); }, versionOf: (id, revision) => versions.of(id, part, revision) }),
    searchPageChoices: {
      name: 'viewChoices', body: { ...known, pageId: params['pageId'], ...body as object }, read: (answer) => ({ ...answer as SharedChoices, mayAdd: false }),
    },
  };
  return (known && ways[name]) ?? null;
}
interface Writing { inTable: Record<string, unknown>; written: (answer: unknown) => unknown; onWritten: () => void; versionOf: (id: string, revision: number | undefined) => string | undefined }
function writing(name: RouteName, body: Write, { inTable, written, onWritten, versionOf }: Writing): Partial<Record<RouteName, Through>> {
  if (name === 'deleteRecords' && 'ids' in body) {
    const { ids } = body;
    return ids.length === 1 ? { deleteRecords: { name: 'viewDelete', body: { ...inTable, recordId: ids[0] }, read: () => { onWritten(); return { ids }; } } } : {};
  }
  if ((name !== 'updateRecords' && name !== 'createRecords') || !('records' in body)) return {};
  const [one] = body.records;
  if (!one || body.records.length !== 1) return {};
  const values = { fields: one.fields, ...(body.convertText ? { convertText: true } : {}) };
  if (name === 'createRecords') return { createRecords: { name: 'viewCreate', body: { ...inTable, ...values }, read: written } };
  const version = versionOf(one.id ?? '', one.ifRevision);
  if (version === undefined) throw new ApiError('conflict', t('This record was changed since you opened it.'), ['records', 0]);
  return { updateRecords: { name: 'viewChange', body: { ...inTable, recordId: one.id, version, ...values }, read: written } };
}
setLinkWay({ through, doubt: (baseId) => { opened.get(doorIn(baseId)?.baseId ?? baseId)?.onDoubt(); } });
