import { pageAddress } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import { keptPlain } from './plain.ts';
import { createStore, useStore } from './store.ts';

const OWN_PARTS = ['automations', 'trash', 'access', 'api', 'snapshots', 'arrival', 'syncs'] as const;
type OwnPart = (typeof OWN_PARTS)[number] | 'extension';
/** Where a base can come from. */
export const MOVE_SOURCES = ['airtable', 'baserow', 'csv', 'zip'] as const;
export type MoveSource = (typeof MOVE_SOURCES)[number];
/** What the computer is that Toastable runs on: only for oneself, for others too, or always on. */
export const PURPOSES = ['me', 'others', 'always'] as const;
export type Purpose = (typeof PURPOSES)[number];
/** What the address bar shows. `APP_PATH` in `packages/shared` has the same addresses for the server. */
export type Place =
  | { page: 'home' } | { page: 'invite' | 'reset' | /** All that a link to join says. */ 'join'; /** Behind the "#", so no server ever sees it. */ secret: string }
  | { page: 'setup'; secret: string; purpose: Purpose | null }
  /** What comes after the first account. `step` null: the first one. `secret`: the code for that account, if there is none yet. */
  | { page: 'firstSteps'; purpose: Purpose | null; step: string | null; secret: string }
  /** Where a provider sends the browser back to. */ | { page: 'sso' }
  | { page: 'account' } | { page: 'admin'; section: string }
  /** The help page. `topic`: the ID of one text in `help/topics.ts`; null: the first one. */
  | { page: 'help'; topic: string | null }
  /** What each version brought. */
  | { page: 'whatsNew' }
  | MovingInPlace
  /** The extensions of a workspace. `extensionId`: open in the editor. */
  | { page: 'extensions'; workspaceId: Id<'workspace'>; extensionId: Id<'extension'> | null }
  /** Who may do what in a workspace and everything in it. */
  | { page: 'workspaceAccess'; workspaceId: Id<'workspace'> }
  /** What is in which base. `workspaceId` null: in all of them. */
  | { page: 'overview'; workspaceId: Id<'workspace'> | null }
  | { page: 'base'; baseId: Id<'base'>; part: 'tables' | OwnPart; /** In the part "syncs": only those of this table. */ tableId: Id<'table'> | null; viewId: Id<'view'> | null; recordId: Id<'record'> | null;
    /** An extension beside the tables. Only in the part "extension". */ extensionPlaceId?: Id<'extensionPlace'> | null;
    /** Open in the editor. Only in the part "automations". */ automationId: Id<'automation'> | null;
    /** The history, with this run open. Of all automations if `automationId` is null. */ runs: Id<'run'> | 'all' | null }
  /** Interfaces have addresses of their own, `/i/…`: whoever has only an interface never sees one of the base. */
  | InterfacePlace;
/** Moving a base into a workspace. `from` null: nothing was chosen yet. What was entered is never in the address. */
export interface MovingInPlace { page: 'movingIn'; workspaceId: Id<'workspace'>; from: MoveSource | null }
export interface InterfacePlace {
  page: 'interface'; baseId: Id<'base'>; interfaceId: Id<'interface'> | null; pageId: Id<'page'> | null;
  /** Open over the page. */ recordId: Id<'record'> | null; /** On a dashboard, the list in which the record stands. */ item: number | null;
  /** What the person has narrowed the page down to, as text: `interfaces/ownFilter.ts` reads it. */ filter: string | null;
  /** The page is being built, `?build=1`. What is open in it isn't in the address then. */ isBuilding: boolean;
}

/** `search`: what stands behind the "?" of the address. Only interfaces and the first steps have something there. */
export function placeFrom(path: string, hash: string, search = ''): Place {
  const parts = path.split('/').filter(Boolean);
  const [first = ''] = parts;
  const secret = hash.replace(/^#/, '');
  if (first === 'invite' || first === 'reset' || first === 'join') return { page: first, secret };
  if (first === 'setup' || first === 'first-steps') {
    const query = new URLSearchParams(search);
    const purpose = PURPOSES.find((one) => one === query.get('for')) ?? null;
    return first === 'setup' ? { page: 'setup', secret, purpose } : { page: 'firstSteps', purpose, step: query.get('step'), secret };
  }
  if (first === 'account' || first === 'sso') return { page: first };
  if (first === 'admin') return { page: 'admin', section: parts[1] ?? 'users' };
  if (first === 'whats-new') return { page: 'whatsNew' };
  if (first === 'help') return { page: 'help', topic: parts[1] ?? null };
  if (first === 'overview') return { page: 'overview', workspaceId: parts[1]?.startsWith('wsp') ? parts[1] as Id<'workspace'> : null };
  if (first === 'access' && parts[1]?.startsWith('wsp')) return { page: 'workspaceAccess', workspaceId: parts[1] as Id<'workspace'> };
  if (first === 'extensions' && parts[1]?.startsWith('wsp')) return { page: 'extensions', workspaceId: parts[1] as Id<'workspace'>, extensionId: parts[2]?.startsWith('ext') ? parts[2] as Id<'extension'> : null };
  if (first === 'move-in' && parts[1]?.startsWith('wsp')) return { page: 'movingIn', workspaceId: parts[1] as Id<'workspace'>, from: MOVE_SOURCES.find((one) => one === parts[2]) ?? null };
  if (first === 'i' && parts[1]?.startsWith('app')) return interfaceFrom(parts, new URLSearchParams(search));
  if (!first.startsWith('app')) return { page: 'home' };
  const named = <T extends string>(prefix: string): T | null => (parts.slice(1).find((part) => part.startsWith(prefix)) as T | undefined) ?? null;
  if (parts[1]?.startsWith('exl')) return basePlace(first as Id<'base'>, { part: 'extension', extensionPlaceId: parts[1] as Id<'extensionPlace'> });
  const part = OWN_PARTS.find((one) => one === parts[1]) ?? 'tables';
  const isBuilding = part === 'automations';
  const runsAt = isBuilding ? parts.indexOf('runs') : -1;
  return { page: 'base', baseId: first as Id<'base'>, part, tableId: named('tbl'), viewId: named('viw'), recordId: named('rec'), automationId: isBuilding ? named('wfl') : null,
    runs: runsAt < 0 ? null : parts[runsAt + 1] as Id<'run'> | undefined ?? 'all' };
}
function interfaceFrom(parts: readonly string[], query: URLSearchParams): Place {
  const at = <T extends string>(index: number, prefix: string): T | null => (parts[index]?.startsWith(prefix) ? parts[index] as T : null);
  const [interfaceId, pageId, recordId] = [at<Id<'interface'>>(2, 'itf'), at<Id<'page'>>(3, 'pag'), at<Id<'record'>>(4, 'rec')];
  const item = query.get('item');
  return { page: 'interface', baseId: parts[1] as Id<'base'>, interfaceId, pageId, recordId, item: item !== null && /^\d{1,2}$/.test(item) ? Number(item) : null, filter: query.get('filter'), isBuilding: query.get('build') === '1' };
}
/** The address of a place inside the app. */
export function pathOf(place: Place): string {
  switch (place.page) {
    case 'interface': {
      const { baseId, interfaceId, pageId, recordId, item, filter, isBuilding } = place;
      if (!interfaceId || !pageId) return `/i/${[baseId, interfaceId].filter(Boolean).join('/')}${interfaceId && isBuilding ? '?build=1' : ''}`;
      if (isBuilding) return `${pageAddress({ baseId, interfaceId, pageId })}?build=1`;
      const address = pageAddress({ baseId, interfaceId, pageId, item, ...(recordId ? { recordId } : {}) });
      return filter ? `${address}${address.includes('?') ? '&' : '?'}filter=${encodeURIComponent(filter)}` : address;
    }
    case 'home': return '/';
    case 'whatsNew': return '/whats-new';
    case 'setup': case 'firstSteps': {
      const query = new URLSearchParams({ ...(place.purpose ? { for: place.purpose } : {}), ...(place.page === 'firstSteps' && place.step !== null ? { step: place.step } : {}) }).toString();
      return `/${place.page === 'setup' ? 'setup' : 'first-steps'}${query && `?${query}`}`;
    }
    case 'admin': return `/admin/${place.section}`;
    case 'help': return place.topic === null ? '/help' : `/help/${place.topic}`;
    case 'overview': return place.workspaceId === null ? '/overview' : `/overview/${place.workspaceId}`;
    case 'workspaceAccess': return `/access/${place.workspaceId}`;
    case 'extensions': return `/extensions/${[place.workspaceId, place.extensionId].filter(Boolean).join('/')}`;
    case 'movingIn': return `/move-in/${[place.workspaceId, place.from].filter(Boolean).join('/')}`;
    case 'base': {
      const { baseId, part, tableId, viewId, recordId, automationId, runs, extensionPlaceId } = place;
      if (part === 'extension') return `/${[baseId, extensionPlaceId].filter(Boolean).join('/')}`;
      const building = [automationId, runs && 'runs', runs !== 'all' && runs];
      return `/${[baseId, ...(part === 'tables' ? (tableId ? [tableId, viewId, recordId] : []) : [part, ...(part === 'automations' ? building : part === 'syncs' ? [tableId] : [])])].filter(Boolean).join('/')}`;
    }
    default: return `/${place.page}`;
  }
}
export const basePlace = (baseId: Id<'base'>, more: Partial<Extract<Place, { page: 'base' }>> = {}): Place => ({ page: 'base', baseId, part: 'tables', tableId: null, viewId: null, recordId: null, automationId: null, runs: null, ...more });
export const interfacePlace = (baseId: Id<'base'>, more: Partial<InterfacePlace> = {}): InterfacePlace =>
  ({ page: 'interface', baseId, interfaceId: null, pageId: null, recordId: null, item: null, filter: null, isBuilding: false, ...more });

const now = (): Place => placeFrom(location.pathname, location.hash, location.search);
const place = createStore<Place>(typeof location === 'undefined' ? { page: 'home' } : now());
if (typeof addEventListener !== 'undefined') addEventListener('popstate', () => { place.set(now()); });

export const usePlace = (): Place => useStore(place);
export const currentPlace = (): Place => place.get();
/** `replace`: the button "back" doesn't lead to where one is now. */
export function goTo(next: Place, { replace = false }: { replace?: boolean } = {}): void {
  const path = keptPlain(pathOf(next));
  if (path !== `${location.pathname}${location.search}` || location.hash) history[replace ? 'replaceState' : 'pushState'](null, '', path);
  place.set(next);
}
