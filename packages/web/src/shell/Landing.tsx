import { useEffect } from 'react';
import type { ReactNode } from 'react';
import type { Id } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Loading } from '../parts/Loading.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { goTo, interfacePlace } from '../state/place.ts';

/** Somebody with exactly one interface is there at once: a list with one entry says nothing. In place of the list, so that "back" doesn't lead to it. `children`: for more than one, or if it can't be said. */
export function Landing({ baseId, children }: { baseId: Id<'base'>; children: ReactNode }) {
  const { state, data } = useLoad(baseId, async () => (await call('listInterfaces', { params: { baseId } })).interfaces);
  const [first] = data ?? [];
  const only = data?.length === 1 && first ? first : null;
  useEffect(() => { if (only) goTo(interfacePlace(baseId, { interfaceId: only.id, pageId: only.pages[0]?.id ?? null }), { replace: true }); }, [only, baseId]);
  return state === 'loading' || only ? <Loading /> : children;
}
