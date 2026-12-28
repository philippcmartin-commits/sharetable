import type { Id, LiveDoor } from '@sharetable/shared';

/** One page of an interface as the way to its records (decision 017). `item`: a number, chart or list on a dashboard. */
interface PageDoor { baseId: Id<'base'>; interfaceId: Id<'interface'>; pageId: Id<'page'>; item: number | null; /** As it is being built. */ isDraft: boolean }
const BETWEEN = '~';

/**
 * The base as this page shows it, written in place of the ID of the base. Whoever loads, changes, watches or remembers something by the ID of a base does it
 * through the page then, without knowing it. Only `call.ts` and `live.ts` take it apart. A place that would forget to do so asks for a base that doesn't exist.
 */
export const behindPage = ({ baseId, interfaceId, pageId, item, isDraft }: PageDoor): Id<'base'> =>
  [baseId, interfaceId, pageId, item ?? '', isDraft ? 'draft' : ''].join(BETWEEN) as Id<'base'>;

/** null: the base itself. */
export function doorIn(baseId: string): PageDoor | null {
  const [base, interfaceId, pageId, item = '', draft] = baseId.split(BETWEEN);
  if (interfaceId === undefined || pageId === undefined) return null;
  return { baseId: base as Id<'base'>, interfaceId: interfaceId as Id<'interface'>, pageId: pageId as Id<'page'>, item: item === '' ? null : Number(item), isDraft: draft === 'draft' };
}
export const isBehindPage = (baseId: string): boolean => baseId.includes(BETWEEN);
/** The base that a page belongs to, or the base itself. */
export const realBase = (baseId: Id<'base'>): Id<'base'> => doorIn(baseId)?.baseId ?? baseId;

/** As the server takes it, with a request or a watched table. undefined: the base itself. */
export function doorFor(baseId: string): LiveDoor | undefined {
  const door = doorIn(baseId);
  return door ? { page: door.pageId, ...(door.item === null ? {} : { item: door.item }), ...(door.isDraft ? { draft: '1' as const } : {}) } : undefined;
}
/** Whether a message about records is meant for this base or page. The same record can be on the screen through several doors, and each shows other fields of it. */
export function isMeantFor(baseId: string, door: LiveDoor | undefined): boolean {
  const mine = doorFor(baseId);
  return mine?.page === door?.page && mine?.item === door?.item && mine?.draft === door?.draft;
}
