import { AppError, doorSchema } from '@sharetable/shared';
import type { Actor, Door, Id, Permission, Route } from '@sharetable/shared';
import { notFound } from './params.ts';
import type { Ports } from './ports.ts';

const NAMES: readonly string[] = ['page', 'item', 'draft'];
const BASE: Door = { via: 'base' };

/**
 * The door that a request names in its address (decision 017), and the rest of its query. Only routes with `doors` take one. Any other route
 * refuses it: were it ignored, somebody could believe that they look through a page while the rights of the base count.
 */
export function splitDoor(route: Route, query: unknown): { door: Door; rest: unknown } {
  const sent = Object.entries((query ?? {}) as Record<string, unknown>);
  const named = sent.filter(([name]) => NAMES.includes(name));
  if (!route.doors) {
    // A route with a query of its own refuses by itself what it doesn't know.
    if (named.length > 0 && !route.query) throw new AppError('invalidRequest', 'This cannot be done through a page', { path: named[0]?.slice(0, 1) as string[] });
    return { door: BASE, rest: query };
  }
  if (named.length === 0) return { door: BASE, rest: query };
  const parsed = doorSchema.safeParse(Object.fromEntries(named));
  // An ID that no page can have answers like a page that doesn't exist.
  if (!parsed.success && parsed.error.issues.some(({ path }) => path[0] === 'page')) throw notFound();
  if (!parsed.success) throw new AppError('invalidRequest', 'This part of a page cannot exist', { path: [String(parsed.error.issues[0]?.path[0] ?? 'page')] });
  const { page, item, draft } = parsed.data;
  if (page === undefined) return { door: BASE, rest: query };
  return { door: { via: 'page', pageId: page, draft: draft === '1', ...(item === undefined ? {} : { item }) }, rest: Object.fromEntries(sent.filter(([name]) => !NAMES.includes(name))) };
}

/**
 * The guard of a route, through a page. Without reading there is nothing: a page out of reach, one that isn't published, another table and a form,
 * which only takes records in by its own route, all answer like something that doesn't exist.
 */
export function checkThroughPage(door: Door, tableId: string | undefined, permissions: readonly Permission[], actor: Actor, access: Pick<Ports['access'], 'table'>): void {
  if (tableId === undefined) throw new Error('A route with doors needs a table in its path');
  if (actor.kind === 'token') throw new AppError('notAllowed', 'API tokens cannot use pages');
  const open = access.table(actor, door, tableId as Id<'table'>).permissions;
  if (!open.has('record.read')) throw notFound();
  if (!permissions.every((permission) => open.has(permission))) throw new AppError('notAllowed', 'This page does not allow this');
}
