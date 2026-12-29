import { newId, t } from '@toastable/shared';
import type { Actor, Cause, Door, Id, InterfaceLook, InterfaceNavigation, PageConfig, PageSummary, Permission, Scope } from '@toastable/shared';
import type { Gate } from '../gate.ts';
import type { PageRequest } from '../pages/building.ts';
import { publishRefusal } from '../pages/rights.ts';
import { pageOf, pagePlaces, storedInterface, storedPages } from '../pages/stored.ts';
import type { StoredInterface, StoredPage } from '../pages/stored.ts';
import type { RecordStore } from '../records/store.ts';
import { pagesNow } from './known.ts';
import { approvableNow } from './writing.ts';
import type { Approvable } from './writing.ts';
import type { PageNow } from './known.ts';
import { isOver } from './rows.ts';
import { untilWritten } from './untilWritten.ts';
import type { LinkedPage, StoredViewLink } from './rows.ts';

export interface LinkContext {
  store: RecordStore; createGate(actor: Actor, door: Door, via: Cause['via']): Gate; may(actor: Actor, permission: Permission, scope: Scope): boolean;
  /** The switches for the whole installation. */ isAllowed(): boolean; mayAllowChanges(): boolean;
}
/** `pages`: only those that a stranger gets now, in the order of the interface. */
interface OpenViewLink { name: string; look: InterfaceLook | null; navigation: InterfaceNavigation | null; pages: PageSummary[] }

/** What a person has through the base, to find out whether they could publish a page. */
export function requestOf(context: LinkContext, actor: Actor, baseId: Id<'base'>): PageRequest {
  const gate = context.createGate(actor, { via: 'base' }, 'app');
  return { store: context.store, baseId, gate, gateAt: (door) => gate.through(door), may: (permission, scope) => context.may(actor, permission, scope) };
}
/** A session that doesn't exist has no other rights than the person. */
export const personNow = (userId: Id<'user'>): Actor => ({ kind: 'user', userId, sessionId: newId('session') });

type Closed = { config: null; problem: string };
/**
 * One look at an interface and the pages of its links, at one moment. What is the same for several links is worked out once: a page, and for each person who
 * keeps links open what they may. Never keep it any longer: a lost right closes a link at the next request.
 */
export class Look {
  readonly #context: LinkContext;
  readonly #interfaceId: Id<'interface'>;
  /** null: it is in the trash, or its base is. */ readonly baseId: Id<'base'> | null;
  readonly #now: ReturnType<typeof pagesNow> | null = null;
  readonly #approvable: ReturnType<typeof approvableNow> | null = null;
  readonly #mayShare = new Map<Id<'user'>, boolean>();
  readonly #requests = new Map<Id<'user'>, PageRequest>();
  #all: StoredPage[] | null = null;
  constructor(context: LinkContext, interfaceId: Id<'interface'>) {
    this.#context = context;
    this.#interfaceId = interfaceId;
    const { store } = context;
    const baseId = pagePlaces(store.db).baseOfInterface(interfaceId);
    const schema = baseId && store.memory.schema(baseId);
    this.baseId = schema ? baseId : null;
    if (!schema) return;
    this.#now = pagesNow(store.db, schema);
    this.#approvable = approvableNow(store.db, schema);
  }
  /** Name, look and navigation go along with every page that somebody has said yes to. */
  get inside(): StoredInterface | null { return this.baseId && storedInterface(this.#context.store.db, this.baseId, this.#interfaceId); }
  /** In the order of the interface. */
  pages(): StoredPage[] { return this.#all ??= storedPages(this.#context.store.db, this.#interfaceId); }
  /** Without reading the others. */
  page(id: Id<'page'>): StoredPage | undefined { return this.#all ? this.#all.find((page) => page.id === id) : pageOf(this.#context.store.db, this.#interfaceId, id) ?? undefined; }
  now(page: Pick<StoredPage, 'published'>): PageNow { return this.#now ? this.#now(page.published) : { config: null, fingerprint: null }; }
  approvable({ published }: Pick<StoredPage, 'published'>, mayChange: boolean): Approvable { return this.#approvable?.(published, mayChange) ?? { approval: null, writes: [] }; }
  /** Whether somebody has said yes to the page as it is now, to its extension, and to what strangers can change there. */
  isApproved(page: StoredPage, own: LinkedPage, { mayChange }: Pick<StoredViewLink, 'mayChange'>): boolean {
    const { config } = this.now(page);
    return config !== null && config.type !== 'form' && (config.type !== 'extension' || own.extension) && this.approvable(page, mayChange).approval === own.approved;
  }
  mayShare(userId: Id<'user'>): boolean {
    const known = this.#mayShare.get(userId) ?? this.#context.may(personNow(userId), 'interface.share', { level: 'interface', id: this.#interfaceId });
    this.#mayShare.set(userId, known);
    return known;
  }
  #requestOf(userId: Id<'user'>, baseId: Id<'base'>): PageRequest {
    const known = this.#requests.get(userId) ?? requestOf(this.#context, personNow(userId), baseId);
    this.#requests.set(userId, known);
    return known;
  }
  /** Why the link doesn't show this page now. */
  open(page: StoredPage, own: LinkedPage, link: StoredViewLink, baseId: Id<'base'>): Closed | { config: PageConfig; problem: null } {
    const { config } = this.now(page);
    const closed = (problem: string): Closed => ({ config: null, problem });
    if (!config) return closed(t('The page is not published'));
    if (config.type === 'form') return closed(t('It is a form now. Forms have links of their own'));
    if (config.type === 'extension' && !own.extension) return closed(t('It runs an extension, and this link shows none'));
    // Building and showing to strangers are two rights. Whoever has only the first must not widen what strangers see, on the page or in a field behind it.
    if (!this.isApproved(page, own, link)) return closed(t('It has changed, and nobody who may share it has confirmed that yet'));
    const refused = untilWritten(this.#context.store.db, `${link.keeperId} ${page.id}`, () => publishRefusal(this.#requestOf(link.keeperId, baseId), config) !== null);
    return refused ? closed(t('Whoever keeps the link open could not publish this page any more')) : { config, problem: null };
  }
}

/** Why nothing of the link can be seen, whichever page is asked for. It stays open only while whoever keeps it could make it today. */
function closedBecause({ isAllowed, store }: LinkContext, look: Look, link: StoredViewLink): string | null {
  // What the link says by itself comes first. So no such link, off and over take the same time.
  if (isOver(link.expiresAt, store.nowMs)) return t('Its time is over');
  if (!isAllowed()) return t('Links are switched off for the whole installation');
  if (!look.baseId) return t('The interface is in the trash');
  return look.mayShare(link.keeperId) ? null : t('Whoever keeps it open may not share this interface any more');
}
interface LookedAt { pages: PageSummary[]; problem: string | null; /** Why a page of the link isn't shown. */ problems: ReadonlyMap<Id<'page'>, string> }
/** All pages of a link, one after the other, so that whoever looks at many links can stop between two of them. */
export function* lookAtPages(context: LinkContext, look: Look, link: StoredViewLink): Generator<undefined, LookedAt> {
  const problems = new Map<Id<'page'>, string>();
  const problem = closedBecause(context, look, link);
  if (problem !== null || !look.baseId) return { pages: [], problem, problems };
  const linked = new Map(link.pages.map((page) => [page.pageId, page]));
  for (const { pageId } of link.pages) problems.set(pageId, t('The page is in the trash'));
  const pages: PageSummary[] = [];
  for (const page of look.pages()) {
    const own = linked.get(page.id);
    if (!own) continue;
    const { config, problem: found } = look.open(page, own, link, look.baseId);
    if (found === null) { problems.delete(page.id); pages.push({ id: page.id, name: page.name, type: config.type }); } else problems.set(page.id, found);
    yield;
  }
  return { pages, problem: pages.length === 0 ? t('None of its pages can be shown') : null, problems };
}
/** null: strangers can see nothing by this link now. */
export function openLink(context: LinkContext, look: Look, link: StoredViewLink): OpenViewLink | null {
  const steps = lookAtPages(context, look, link);
  for (;;) {
    const { done, value } = steps.next();
    if (!done) continue;
    const { inside } = look;
    return inside && value.pages.length > 0 ? { name: inside.name, look: inside.look, navigation: inside.navigation, pages: value.pages } : null;
  }
}
/** The same for one page, without a look at the others. */
export function opensPage(context: LinkContext, look: Look, link: StoredViewLink, pageId: Id<'page'>): boolean {
  const own = link.pages.find((page) => page.pageId === pageId);
  if (!own || closedBecause(context, look, link) !== null || !look.baseId) return false;
  const page = look.page(pageId);
  return page !== undefined && look.open(page, own, link, look.baseId).problem === null;
}
