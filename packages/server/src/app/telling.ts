import { ROUTES } from '@sharetable/shared';
import type { RouteName } from '@sharetable/shared';
import type { Handlers } from '../http/server.ts';
import type { Live } from '../live/live.ts';

/** These can change what somebody else may see. */
const CHANGES_ACCESS: ReadonlySet<RouteName> = new Set<RouteName>(['updateUser', 'removeUser', 'updateGroup', 'removeGroup', 'updateRole', 'updateSettings']);

/**
 * Open screens hear at once when an account or a group changed. After a route in the list everyone fetches again. After the others only
 * sessions and rights are looked at, which ends connections without a session: a sign-in must not make everyone fetch.
 */
export function tellingLive<H extends Partial<Handlers>>(handlers: H, live: Pick<Live, 'accessChanged' | 'check'>, settingsChanged: () => void): H {
  const told = Object.entries(handlers).map(([name, handler]) => {
    if (ROUTES[name as RouteName].method === 'GET') return [name, handler];
    return [name, async (input: never): Promise<unknown> => {
      // Also after an error: a refused password can end sessions too.
      try { return await (handler as (input: never) => unknown)(input); } finally {
        if (CHANGES_ACCESS.has(name as RouteName)) live.accessChanged(); else live.check();
        if (name === 'updateSettings') settingsChanged();
      }
    }];
  });
  return Object.fromEntries(told) as H;
}
