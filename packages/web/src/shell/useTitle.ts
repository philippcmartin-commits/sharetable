import { useEffect } from 'react';
import type { BaseDescription, InterfaceSummary } from '@sharetable/shared';
import { inbox } from '../state/inbox.ts';
import { useInterfaces } from '../state/interfaces.ts';
import { usePlace } from '../state/place.ts';
import type { Place } from '../state/place.ts';
import { useBase } from '../state/places.ts';
import { useStore } from '../state/store.ts';

/** What the tab of the browser says: what is unread, where one is, and the app. */
export function titleOf(place: Place, base: BaseDescription | null, unread: number, interfaces: readonly InterfaceSummary[] = []): string {
  const table = place.page !== 'base' ? undefined : place.part === 'extension' ? base?.extensions?.find(({ id }) => id === place.extensionPlaceId)?.name : base?.tables.find(({ id }) => id === place.tableId)?.name;
  const open = place.page === 'interface' ? interfaces.find(({ id }) => id === place.interfaceId) : undefined;
  const page = place.page === 'interface' ? open?.pages.find(({ id }) => id === place.pageId)?.name : undefined;
  const parts = [table, place.page === 'base' ? base?.name : undefined, page, open?.name, 'ShareTable'].filter((part) => part !== undefined);
  return `${unread > 0 ? `(${unread}) ` : ''}${parts.join(' · ')}`;
}
/** `isCovered`: names of tables and bases stay hidden too. */
export function useTitle(isCovered: boolean): void {
  const { data } = useBase();
  const { data: interfaces } = useInterfaces();
  const title = titleOf(usePlace(), data, useStore(inbox).unread, interfaces ?? []);
  const shown = isCovered ? 'ShareTable' : title;
  useEffect(() => { document.title = shown; }, [shown]);
}
