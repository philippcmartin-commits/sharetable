import type { Id } from '../model/ids.ts';

/** An interface by link. No search engine keeps it. */
export const VIEW_BY_LINK = '/v';
/** The page in which an extension runs. It isn't one of the app, and it knows nothing by itself. */
export const EXTENSION_FRAME = '/extension-frame';

interface PagePlace { baseId: Id<'base'>; interfaceId: Id<'interface'>; pageId: Id<'page'>; recordId?: Id<'record'>; /** On a dashboard, the list in which the record stands. */ item?: number | null }
/** An open page, with a record over it. Interfaces have addresses of their own, so one of the base never looks as if it could be opened with an interface only. */
export const pageAddress = ({ baseId, interfaceId, pageId, recordId, item }: PagePlace): string =>
  `/i/${[baseId, interfaceId, pageId, ...(recordId ? [recordId] : [])].join('/')}${typeof item === 'number' ? `?item=${item}` : ''}`;
