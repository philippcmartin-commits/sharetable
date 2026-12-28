import { createHash } from 'node:crypto';
import { AppError } from '@sharetable/shared';
import type { AccessService, Actor, Door, Id, Permission, Scope } from '@sharetable/shared';
import type { Gate } from '../data/gate.ts';
import type { PageRequest } from '../data/pages/building.ts';
import { listInterfaces, readPage, readPageDraft } from '../data/pages/describe.ts';
import { pagePlaces, storedPages } from '../data/pages/stored.ts';
import type { RecordStore } from '../data/records/store.ts';
import { readBase } from '../data/structure/index.ts';

/** Answers that this person gets, in short, to notice that they are other ones. */
export interface Described {
  /** "Read base". null: closed or gone. */ base: string | null;
  /** The interfaces they have a role on, with the state of the pages in them. null: neither the base nor an interface is open to them. */ list: string | null;
  /** Each watched page, by ID and whether it is the draft. */ open: ReadonlyMap<string, string | null>;
}
interface Parts { store: RecordStore; access: Pick<AccessService, 'can' | 'canGrant'> }

/** `known`: what they were told of it before still counts, so only what is new here is looked at. */
export function describe({ store, access }: Parts, actor: Actor, gate: Gate, baseId: Id<'base'>, doors: Iterable<Door>, known: Described | null = null): Described {
  const may = (permission: Permission, scope: Scope | null): boolean => access.can(actor, permission, scope).allowed;
  const request: PageRequest = { store, baseId, gate, gateAt: (door) => gate.through(door), may, mayGive: (scope) => access.canGrant(actor, scope) };
  const pages = new Map([...doors].flatMap((door) => (door.via === 'page' ? [[`${door.pageId} ${door.draft}`, door] as const] : [])));
  const old = (key: string): string | null | undefined => known?.open.get(key);
  return {
    base: known ? known.base : inShort(() => readBase({ db: store.db, store, clock: () => store.nowMs }, { gate, may, mayInTrash: () => false }, baseId)),
    list: known ? known.list : inShort(() => listInterfaces(request).map((one) => [one, statesOf(request, one.id, one.permissions.includes('interface.edit'))])),
    open: new Map([...pages].map(([key, door]) => { const before = old(key); return [key, before === undefined ? inShort(() => pageBehind(request, door)) : before]; })),
  };
}
/** What is on a page is in no list, so what was published counts too, and for builders each saved draft. A reader is told nothing about drafts. */
const statesOf = ({ store: { db } }: PageRequest, id: Id<'interface'>, builds: boolean): unknown[] =>
  storedPages(db, id).flatMap(({ revision, published }): unknown[] => (builds ? [[revision, published]] : published === null ? [] : [published]));
/** With the rights that the routes ask for. */
function pageBehind(request: PageRequest, { pageId, draft }: Extract<Door, { via: 'page' }>): unknown {
  const places = pagePlaces(request.store.db);
  const interfaceId = places.interfaceOf(pageId);
  if (!interfaceId || places.baseOfInterface(interfaceId) !== request.baseId || !request.may(draft ? 'interface.edit' : 'record.read', { level: 'interface', id: interfaceId })) return null;
  return (draft ? readPageDraft : readPage)(request, { interfaceId, pageId });
}

/** null: closed or gone. */
function inShort(ask: () => unknown): string | null {
  try {
    return createHash('sha256').update(JSON.stringify(ask())).digest('base64');
  } catch (error) {
    if (error instanceof AppError && error.code === 'notFound') return null;
    throw error;
  }
}
