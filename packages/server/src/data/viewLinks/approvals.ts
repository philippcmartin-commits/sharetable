import type { Id, PublishPlan } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';
import { pagesNow } from './known.ts';
import { approvableNow, isWider } from './writing.ts';
import type { Approvable } from './writing.ts';
import { isOver } from './rows.ts';

/*
 * A page of a link is shown only as long as it is what somebody who may share it said yes to (`approved`). A change by somebody with that right is a yes,
 * too, but only for a page that was open a moment before, and never to anything new that strangers can change: that
 * takes a look and a password, see `links.ts`. After any other change the page is left out until somebody looks at it and confirms it.
 */
interface OnLink {
  linkId: Id<'viewLink'>; pageId: Id<'page'>; interfaceId: Id<'interface'>; approved: string; /** See `Way`. '' if nothing of it is in the trash. */ whole: string;
  published: string | null; extension: boolean; mayChange: boolean; /** The link is on and its time isn't over, and the page isn't in the trash. Only then somebody can be told what a change shows, and mean it. */ isOpen: boolean;
}
/**
 * `gone`: something went to the trash. What was approved until then is kept beside it (`whole`), one step far.
 * `back`: something came from there. What it reads can have changed in the meantime, and nothing was warned about, so this is never a yes to anything new,
 * whoever does it. What was approved before it went is so again if it is exactly that, and if whoever brings it back may share: somebody may have deleted
 * it so that strangers don't see it.
 */
export type Way = 'gone' | 'back' | 'changed';

function pagesOnLinks(db: Database, baseId: Id<'base'>, nowMs: number): OnLink[] {
  return prepared(db, `SELECT p.link_id, p.page_id, p.approved, p.approved_whole, p.extension, l.may_change, g.interface_id, g.published, l.is_on, l.is_trial, l.expires_at, i.deleted_at IS NULL AND g.deleted_at IS NULL AS is_here
    FROM interfaces i JOIN view_links l ON l.interface_id = i.id JOIN view_link_pages p ON p.link_id = l.id JOIN pages g ON g.id = p.page_id WHERE i.base_id = ?`).all(baseId)
    .map((row): OnLink => ({
      linkId: row['link_id'] as Id<'viewLink'>, pageId: row['page_id'] as Id<'page'>, interfaceId: row['interface_id'] as Id<'interface'>, approved: String(row['approved']), whole: String(row['approved_whole']),
      published: row['published'] as string | null, extension: row['extension'] === 1, mayChange: row['may_change'] === 1,
      isOpen: row['is_here'] === 1 && row['is_on'] === 1 && row['is_trial'] === 0 && !isOver(row['expires_at'] as string | null, nowMs),
    }));
}
/** As they are right before a change. */
type Known = OnLink & { was: Approvable };
interface Before { links: Known[] }
export function beforeChange(db: Database, baseId: Id<'base'>, schema: BaseSchema | null, nowMs: number): Before {
  const all = schema ? pagesOnLinks(db, baseId, nowMs).filter(({ approved, whole }) => approved !== '' || whole !== '') : [];
  if (!schema || all.length === 0) return { links: [] };
  const now = approvableNow(db, schema);
  return { links: all.map((one) => ({ ...one, was: now(one.published, one.mayChange) })) };
}
/** Shown until now, and as somebody said yes to it. */
const wasShown = ({ approved, was }: Known): boolean => approved !== '' && approved === was.approval;
/** Right after the change, in the same transaction. `schemaNow` null: the base is in the trash, and nothing of it is shown. */
export function settleApprovals(db: Database, { links }: Before, schemaNow: () => BaseSchema | null, mayShare: (interfaceId: Id<'interface'>) => boolean, way: Way): void {
  const schema = links.length > 0 ? schemaNow() : null;
  if (!schema) return;
  const now = approvableNow(db, schema);
  const texts = new Map<Id<'page'>, string | null>();
  const publishedNow = (id: Id<'page'>): string | null => {
    if (!texts.has(id)) texts.set(id, (prepared(db, 'SELECT published FROM pages WHERE id = ?').get(id)?.['published'] ?? null) as string | null);
    return texts.get(id) ?? null;
  };
  const write = prepared(db, 'UPDATE view_link_pages SET approved = ?, approved_whole = ? WHERE link_id = ? AND page_id = ?');
  for (const one of links) {
    const then = now(publishedNow(one.pageId), one.mayChange);
    const { approval: next } = then;
    if (next === one.was.approval) continue;
    const wasOpen = wasShown(one);
    if (way === 'back') {
      if (next !== null && next === one.whole && mayShare(one.interfaceId)) write.run(one.whole, '', one.linkId, one.pageId);
      else write.run('', '', one.linkId, one.pageId);
      continue;
    }
    const isYes = wasOpen && next !== null && one.isOpen && !isWider(one.was, then) && mayShare(one.interfaceId);
    write.run(isYes ? next : '', way === 'gone' && wasOpen ? one.approved : '', one.linkId, one.pageId);
  }
}
/** For a change of a rule or of what is published. `by`: whoever does it. */
export function keepingApprovals<T>(store: RecordStore, baseId: Id<'base'>, by: Id<'user'> | null, work: () => T): { value: T; /** Of those that were shown. */ touched: Touched[] } {
  const schema = store.memory.schema(baseId);
  const before = beforeChange(store.db, baseId, schema, store.nowMs);
  const value = work();
  settleApprovals(store.db, before, () => schema, (id) => store.mayShare(by, id), 'changed');
  if (!schema || before.links.length === 0) return { value, touched: [] };
  const now = approvableNow(store.db, schema);
  return { value, touched: touchedBy(before.links, (one) => now(one.published, one.mayChange)) };
}
/** Taken back from publishing: whoever publishes it again shows it to people with a role, and not to strangers. */
export function forgetApprovals(db: Database, pageId: Id<'page'>): void { prepared(db, "UPDATE view_link_pages SET approved = '', approved_whole = '' WHERE page_id = ?").run(pageId); }

/** `opensMore`: strangers could change something new there, so nobody's change counts as a yes. */
export interface Touched { pageId: Id<'page'>; interfaceId: Id<'interface'>; opensMore?: true }
/** Each page once, however many links have it. */
const once = (links: readonly (Touched | OnLink)[]): Touched[] => [...new Map(links.map(({ pageId, interfaceId }) => [pageId, { pageId, interfaceId }])).values()];
/** Those that are shown and another one afterwards. */
function touchedBy(links: readonly Known[], thenOf: (one: Known) => Approvable): Touched[] {
  const changed = links.filter((one) => one.isOpen && wasShown(one)).map((one) => ({ one, then: thenOf(one) })).filter(({ one, then }) => then.approval !== one.was.approval);
  const wider = new Set(changed.flatMap(({ one, then }) => (isWider(one.was, then) ? [one.pageId] : [])));
  return once(changed.map(({ one }) => one)).map((one) => (wider.has(one.pageId) ? { ...one, opensMore: true } : one));
}
/** Pages that people look at by link and that show something else as soon as the base is like `after`. */
export function pagesTouched(store: RecordStore, before: BaseSchema, after: BaseSchema, way: Way, by: Id<'user'> | null): Touched[] {
  const { links } = beforeChange(store.db, before.id, before, store.nowMs);
  if (links.length === 0) return [];
  const next = approvableNow(store.db, after);
  return touchedBy(links.filter((one) => !(way === 'back' && next(one.published, one.mayChange).approval === one.whole && store.mayShare(by, one.interfaceId))), (one) => next(one.published, one.mayChange));
}
/**
 * What it means for everybody with a link to this page if `by` publishes `text`: 'shown' at once, 'leftOut' until somebody confirms it, or 'otherKind', which a
 * link doesn't show. null: nothing changes for them. By the same rule as `settleApprovals`.
 */
export function publishingMeans(store: RecordStore, schema: BaseSchema, pageId: Id<'page'>, text: string, by: Id<'user'> | null): PublishPlan['links'] {
  const links = pagesOnLinks(store.db, schema.id, store.nowMs).filter((one) => one.pageId === pageId && one.isOpen);
  const [first] = links;
  if (!first) return null;
  const { config } = pagesNow(store.db, schema)(text);
  if (config?.type === 'form' || (config?.type === 'extension' && links.some(({ extension }) => !extension))) return 'otherKind';
  const now = approvableNow(store.db, schema);
  const other = links.map((one) => ({ one, was: now(one.published, one.mayChange), then: now(text, one.mayChange) })).filter(({ one, then }) => one.approved !== then.approval);
  if (other.length === 0) return null;
  return other.every(({ one, was, then }) => one.approved === was.approval && !isWider(was, then)) && store.mayShare(by, first.interfaceId) ? 'shown' : 'leftOut';
}
/** Pages of links that are on and don't show them, because nobody has said yes to what they are now. `only`: one page of the interface. */
export function pagesLeftOut(store: RecordStore, baseId: Id<'base'>, interfaceId: Id<'interface'>, only: Id<'page'> | null): Touched[] {
  const schema = store.memory.schema(baseId);
  const links = schema ? pagesOnLinks(store.db, baseId, store.nowMs).filter((one) => one.isOpen && one.interfaceId === interfaceId && one.published !== null && (only === null || one.pageId === only)) : [];
  if (!schema || links.length === 0) return [];
  const now = approvableNow(store.db, schema);
  return once(links.filter(({ approved, published, mayChange }) => now(published, mayChange).approval !== approved));
}
