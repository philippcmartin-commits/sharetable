import { useMemo, useSyncExternalStore } from 'react';
import { VIEW_BY_LINK } from '@toastable/shared';
import { keptPlain } from '../../state/plain.ts';
import type { PageWay } from '../way.ts';

type Spot = PageWay['spot'];
export interface PlaceByLink { pageId: string | null; spot: Spot }
export const NOWHERE: Spot = { recordId: null, item: null, filter: null };

/** `/v#<secret>/<page>`. No browser sends along what stands behind "#". */
export function partsOf(hash: string): { secret: string; pageId: string | null } {
  const [secret = '', pageId = ''] = hash.replace(/^#/, '').split('/');
  return { secret, pageId: pageId || null };
}
export const addressIn = (secret: string, pageId: string): string => `${VIEW_BY_LINK}#${secret}/${pageId}`;

const listeners = new Set<() => void>();
const tellAll = (): void => { for (const listener of [...listeners]) listener(); };
function follow(listener: () => void): () => void {
  listeners.add(listener);
  for (const event of ['popstate', 'hashchange']) addEventListener(event, listener);
  return () => { listeners.delete(listener); for (const event of ['popstate', 'hashchange']) removeEventListener(event, listener); };
}
const spotIn = (state: unknown): Spot => ({ ...NOWHERE, ...(state as { spot?: Partial<Spot> } | null)?.spot });
const now = (): string => JSON.stringify([location.hash, spotIn(history.state)]);

/** Where one is. The page stands in the address. What is open on it and what it is narrowed down to is kept beside it, so "back" works and no value from a table gets into an address. */
export function useAddress(): { secret: string; at: PlaceByLink; go: (to: PlaceByLink, options?: { replace?: boolean }) => void } {
  const key = useSyncExternalStore(follow, now);
  return useMemo(() => {
    const [hash, spot] = JSON.parse(key) as [string, Spot];
    const { secret, pageId } = partsOf(hash);
    return {
      secret, at: { pageId, spot },
      go(to, { replace = false } = {}) {
        history[replace ? 'replaceState' : 'pushState']({ spot: to.spot }, '', keptPlain(to.pageId === null ? `${VIEW_BY_LINK}#${secret}` : addressIn(secret, to.pageId)));
        tellAll();
      },
    };
  }, [key]);
}
