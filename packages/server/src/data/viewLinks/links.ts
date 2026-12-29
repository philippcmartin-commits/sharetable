import { AppError, VIEW_LINK, newId, phrase } from '@toastable/shared';
import type { Actor, BodyOf, Id, PageConfig, ViewLinkSummary } from '@toastable/shared';
import { inTransaction } from '../../db/open.ts';
import type { PageRequest } from '../pages/building.ts';
import { schemaOf } from '../pages/building.ts';
import { publishRefusal } from '../pages/rights.ts';
import { readConfig, storedInterface, storedPages, typeIn } from '../pages/stored.ts';
import type { StoredPage } from '../pages/stored.ts';
import { missing } from '../structure/request.ts';
import { versionFor } from './fingerprint.ts';
import { Look, lookAtPages, requestOf } from './open.ts';
import { pausing } from './pause.ts';
import { tablesBehind } from './readable.ts';
import type { LinkContext } from './open.ts';
import { approvableNow } from './writing.ts';
import { addLink, changeLink, deleteLink, deleteTrials, hasRulesForSome, linkById, linksOf, isOver, onlyLooks } from './rows.ts';
import type { LinkedPage, StoredViewLink } from './rows.ts';

interface AskedInterface { actor: Actor; baseId: Id<'base'>; interfaceId: Id<'interface'> }
type Chosen = BodyOf<'previewViewLink'>['pages'];
type Rights = Pick<StoredViewLink, 'mayChange' | 'mayDelete'>;
type Seen = BodyOf<'createViewLink'>['pages'];
/** A published page that this person may show to strangers. */
export interface SharablePage { page: StoredPage; config: PageConfig; extension: boolean }

/** With breaks: a hundred links with twenty pages each are a lot to look at, and everybody else waits meanwhile. */
export async function listViewLinks(context: LinkContext, asked: AskedInterface): Promise<ViewLinkAnswerParts> {
  const { store: { db } } = context;
  storedInterface(db, asked.baseId, asked.interfaceId);
  const look = new Look(context, asked.interfaceId);
  const schema = schemaOf({ store: context.store, baseId: asked.baseId });
  const all = look.pages();
  const places = new Map(all.map((page, index) => [page.id, { page, index }]));
  /** As in the interface, and last what isn't there any more. */
  const inOrder = (one: LinkedPage, other: LinkedPage): number => (places.get(one.pageId)?.index ?? all.length) - (places.get(other.pageId)?.index ?? all.length);
  const pages = all.flatMap(({ id, name, published }) => (published === null || typeIn(published) === 'form' ? [] : [{ id, name, type: typeIn(published) }]));
  const pause = pausing();
  const limited = new Map<Id<'page'>, boolean>();
  const links: ViewLinkSummary[] = [];
  for (const link of linksOf(db, asked.interfaceId)) {
    const steps = lookAtPages(context, look, link);
    let step = steps.next();
    while (!step.done) { await pause(); step = steps.next(); }
    const { problem, problems } = step.value;
    const { id, name, isOn, expiresAt, createdAt, keptBy, opened, mayChange, mayDelete } = link;
    const shown: ViewLinkSummary['pages'] = [];
    for (const own of link.pages.toSorted(inOrder)) {
      const page = places.get(own.pageId)?.page;
      const { config } = page ? look.now(page) : { config: null };
      if (config && !limited.has(own.pageId)) limited.set(own.pageId, hasRulesForSome(db, tablesBehind(schema, [config])));
      shown.push({ pageId: own.pageId, extension: own.extension, name: page?.name ?? null, isLeftOut: !page || !look.isApproved(page, own, link), problem: problems.get(own.pageId) ?? null });
      await pause();
    }
    links.push({ id, name, isOn, expiresAt, createdAt, keptBy, opened, mayChange, mayDelete, problem, hasPassword: link.passwordHash !== null, hasOtherRules: link.pages.some(({ pageId }) => limited.get(pageId) === true), pages: shown });
  }
  return { pages, links };
}
/** Tables of which something can be read through a link that is on and not over. For whoever limits a group there: a link knows no groups. */
export function tablesByLink(store: LinkContext['store'], { baseId, interfaceId }: Pick<AskedInterface, 'baseId' | 'interfaceId'>): Id<'table'>[] {
  const linked = new Set(linksOf(store.db, interfaceId).filter(({ isOn, expiresAt }) => isOn && !isOver(expiresAt, store.nowMs)).flatMap(({ pages }) => pages.map(({ pageId }) => pageId)));
  const pages = storedPages(store.db, interfaceId).flatMap(({ id, published }) => (linked.has(id) ? readConfig(published) ?? [] : []));
  return tablesBehind(schemaOf({ store, baseId }), pages);
}
interface ViewLinkAnswerParts { links: ViewLinkSummary[]; pages: { id: Id<'page'>; name: string; type: PageConfig['type'] }[] }

function needSharer(context: LinkContext, { actor, baseId, interfaceId }: AskedInterface): PageRequest {
  if (!context.isAllowed()) throw new AppError('notAllowed', 'Links to look at an interface are switched off for the whole installation');
  if (!context.may(actor, 'interface.share', { level: 'interface', id: interfaceId })) throw new AppError('notAllowed', 'You do not have the permission for this');
  const request = requestOf(context, actor, baseId);
  storedInterface(context.store.db, baseId, interfaceId);
  return request;
}
/** A switch of its own, off at first, so that nobody opens an installation by accident. */
function needChangesAllowed(context: LinkContext, mayChange: boolean): void {
  if (mayChange && !context.mayAllowChanges()) throw new AppError('notAllowed', 'Links that let people without an account change something are switched off for the whole installation');
}
/** Whoever makes a link gives out what these pages show, so they need the right for it and all that publishing each page needs. */
export function needSharable(context: LinkContext, asked: AskedInterface, chosen: Chosen, mayChange: boolean): { request: PageRequest; pages: SharablePage[] } {
  const request = needSharer(context, asked);
  needChangesAllowed(context, mayChange);
  const { interfaceId } = asked;
  const stored = new Map(storedPages(context.store.db, interfaceId).map((page) => [page.id, page]));
  const pages = chosen.map(({ pageId, extension }, index): SharablePage => {
    const refuse = (message: Parameters<typeof phrase>[0]): never => { throw new AppError('invalidValue', message, { path: ['pages', index] }); };
    const page = stored.get(pageId);
    const config = page ? readConfig(page.published) : null;
    if (!page || !config) return refuse(phrase('This page does not exist here, or it is not published'));
    if (config.type === 'form') return refuse(phrase('A form cannot be shown by this link. It has links of its own'));
    if (config.type === 'extension' && !extension) return refuse(phrase('This page runs an extension. Say that everybody with the link may read its code'));
    const refused = publishRefusal(request, config);
    if (refused) throw new AppError('notAllowed', refused.message, { path: ['pages', index] });
    return { page, config, extension };
  });
  return { request, pages };
}
/** A rule that shows each group its own records says nothing about a stranger, who then sees them all. Nobody should find that out afterwards. */
export function needKnownRules(request: PageRequest, pages: readonly PageConfig[], isKnown: boolean): void {
  if (isKnown || !hasRulesForSome(request.store.db, tablesBehind(schemaOf(request), pages))) return;
  throw new AppError('invalidValue', 'These pages have access rules for certain people, groups or roles. They do not count for a link. Confirm that you know this', { path: ['despiteRules'] });
}
/** As these pages are now: this person has just said yes to them. */
export function linkedNow(request: PageRequest, pages: readonly SharablePage[], mayChange: boolean): LinkedPage[] {
  const now = approvableNow(request.store.db, schemaOf(request));
  return pages.map(({ page: { id, published }, extension }) => ({ pageId: id, approved: now(published, mayChange).approval ?? '', extension }));
}
/** For the window: goes back with the yes. */
export const versionsOf = (request: PageRequest, pages: readonly SharablePage[], mayChange: boolean): { pageId: Id<'page'>; version: string }[] =>
  linkedNow(request, pages, mayChange).map(({ pageId, approved }) => ({ pageId, version: versionFor(pageId, approved) }));
/** A yes is about what was on the screen. If a page or a field behind it is another one by now, nobody has seen what they say yes to. */
function needSeen(request: PageRequest, pages: readonly SharablePage[], seen: Seen, mayChange: boolean): LinkedPage[] {
  const linked = linkedNow(request, pages, mayChange);
  const changed = linked.findIndex(({ pageId, approved }) => seen.find((one) => one.pageId === pageId)?.version !== versionFor(pageId, approved));
  if (changed >= 0) throw new AppError('conflict', 'One of these pages has changed since you looked at it. Look at it again', { path: ['pages', changed, 'version'] });
  return linked;
}

/** The secret and the password never come here, only what is stored of them. */
interface Hashes { secretHash: string; passwordHash: string | null }
export function createViewLink(
  context: LinkContext, asked: AskedInterface, { name, pages: chosen, expiresAt, despiteRules, mayChange, mayDelete }: BodyOf<'createViewLink'>, hashes: Hashes, made: (id: Id<'viewLink'>) => void,
): Id<'viewLink'> {
  const { store: { db, nowMs } } = context;
  const id = newId('viewLink');
  const now = new Date(nowMs).toISOString();
  inTransaction(db, () => {
    const { request, pages } = needSharable(context, asked, chosen, mayChange);
    const linked = needSeen(request, pages, chosen, mayChange);
    needKnownRules(request, pages.map(({ config }) => config), despiteRules);
    if (linksOf(db, asked.interfaceId).length >= VIEW_LINK.perInterface) throw new AppError('conflict', phrase('An interface has at most {number} links. Delete one that nobody uses', { number: VIEW_LINK.perInterface }));
    deleteTrials(db, keeper(asked.actor), asked.interfaceId, now);
    addLink(db, { id, interfaceId: asked.interfaceId, name, expiresAt, isTrial: false, keeperId: keeper(asked.actor), createdAt: now, pages: linked, mayChange, mayDelete, ...hashes });
    made(id);
  });
  return id;
}
export type Trial = ReturnType<typeof needSharable> & { link: StoredViewLink };
/**
 * For somebody who is about to make a link: opens the same pages for a while, only to look at them. `describe` sees the link as it is going to be, so that it can say
 * what strangers may change.
 */
export function createTrial<T>(
  context: LinkContext, asked: AskedInterface, { pages: chosen, ...rights }: { pages: Chosen } & Rights, { secretHash, minutes }: { secretHash: string; minutes: number },
  { made, describe }: { made: (id: Id<'viewLink'>) => void; describe: (trial: Trial) => T },
): T {
  const { store: { db, nowMs } } = context;
  const id = newId('viewLink');
  const at = (ms: number): string => new Date(ms).toISOString();
  return inTransaction(db, () => {
    const sharable = needSharable(context, asked, chosen, rights.mayChange);
    deleteTrials(db, keeper(asked.actor), asked.interfaceId, at(nowMs));
    addLink(db, {
      id, interfaceId: asked.interfaceId, name: '', passwordHash: null, expiresAt: at(nowMs + minutes * 60_000), isTrial: true, keeperId: keeper(asked.actor), createdAt: at(nowMs),
      pages: linkedNow(sharable.request, sharable.pages, false), secretHash, ...rights,
    });
    made(id);
    const link = linkById(db, id);
    if (!link) throw missing();
    const described = describe({ ...sharable, link });
    onlyLooks(db, id);
    return described;
  });
}

type Changes = Omit<BodyOf<'updateViewLink'>, 'password'> & { /** undefined: stays as it is. */ passwordHash?: string | null };
/** Whether it lets anybody see more, or for longer. Then it needs what making the link needs, and closing it doesn't. */
export function opensMore(link: Pick<StoredViewLink, 'expiresAt'> & Rights, { pages, isOn, password, expiresAt, ...rights }: Pick<BodyOf<'updateViewLink'>, 'pages' | 'isOn' | 'password' | 'expiresAt'> & Unset): boolean {
  const isLater = expiresAt !== undefined && link.expiresAt !== null && (expiresAt === null || Date.parse(expiresAt) > Date.parse(link.expiresAt));
  return pages !== undefined || isOn === true || password === null || isLater || allowsMore(link, rights);
}
type Unset = { [K in keyof Rights]?: Rights[K] | undefined };
const allowsMore = (link: Rights, { mayChange, mayDelete }: Unset): boolean => (mayChange === true && !link.mayChange) || (mayDelete === true && !link.mayDelete);
export function updateViewLink(context: LinkContext, asked: AskedInterface, id: Id<'viewLink'>, { despiteRules, pages: chosen, passwordHash, ...wanted }: Changes): void {
  const { store: { db } } = context;
  inTransaction(db, () => {
    const link = needLink(context, asked, id);
    let seen: LinkedPage[] | null = null;
    const mayChange = wanted.mayChange ?? link.mayChange;
    const mayDelete = wanted.mayDelete ?? (mayChange && link.mayDelete);
    if (mayDelete && !mayChange) throw new AppError('invalidValue', phrase('Who may delete may also change'), { path: ['mayDelete'] });
    // Nobody lets strangers write into pages that they haven't looked at for that.
    if (allowsMore(link, { mayChange, mayDelete }) && !chosen) throw new AppError('invalidRequest', 'Look at the pages first', { path: ['pages'] });
    const next = {
      ...link, name: wanted.name ?? link.name, isOn: wanted.isOn ?? link.isOn,
      mayChange, mayDelete, expiresAt: wanted.expiresAt === undefined ? link.expiresAt : wanted.expiresAt, passwordHash: passwordHash === undefined ? link.passwordHash : passwordHash,
    };
    if (opensMore(link, { ...wanted, pages: chosen, password: passwordHash })) {
      // Only a request that names pages says yes to them. Otherwise what is left out now stays so, and the rest needs what it would need anew.
      const { request, pages } = needSharable(context, asked, chosen ?? stillApproved(context, link), allowsMore(link, { mayChange, mayDelete }));
      if (chosen) seen = needSeen(request, pages, chosen, mayChange);
      needKnownRules(request, pages.map(({ config }) => config), despiteRules);
      next.keeperId = keeper(asked.actor);
    }
    if (!seen && mayChange !== link.mayChange) seen = onlyShown(context, link);
    changeLink(db, next, seen);
  });
}
/** Pages that are as somebody said yes to them, whoever keeps the link open. */
function stillApproved(context: LinkContext, link: StoredViewLink): LinkedPage[] {
  const look = new Look(context, link.interfaceId);
  return link.pages.filter((own) => { const page = look.page(own.pageId); return page !== undefined && look.isApproved(page, own, link); });
}
/** From now on it only shows them. What was left out stays so. */
function onlyShown(context: LinkContext, link: StoredViewLink): LinkedPage[] {
  const look = new Look(context, link.interfaceId);
  return link.pages.map((own) => { const page = look.page(own.pageId); return { ...own, approved: (page && look.isApproved(page, own, link) && look.approvable(page, false).approval) || '' }; });
}
export function removeViewLink(context: LinkContext, asked: AskedInterface, id: Id<'viewLink'>): void {
  const { store: { db } } = context;
  inTransaction(db, () => { needLink(context, asked, id); deleteLink(db, id); });
}
/** One of another interface is as unknown as a trial. */
export function needLink({ store: { db } }: Pick<LinkContext, 'store'>, { baseId, interfaceId }: AskedInterface, id: Id<'viewLink'>): StoredViewLink {
  storedInterface(db, baseId, interfaceId);
  const link = linkById(db, id);
  if (!link || link.interfaceId !== interfaceId || link.isTrial) throw missing();
  return link;
}
export function keeper(actor: Actor): Id<'user'> {
  if (actor.kind !== 'user' || actor.viewingAs) throw new AppError('notAllowed', 'Only a signed-in person can share an interface');
  return actor.userId;
}
