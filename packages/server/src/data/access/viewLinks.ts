import type { Id } from '@sharetable/shared';
import type { Statements } from './statements.ts';

/** What the access service has to know of a link to look at an interface. Password and end are checked where it is opened. */
interface AccessViewLink { interfaceId: Id<'interface'>; isOn: boolean; /** `extension`: a page that runs one is open too. */ pages: ReadonlyMap<Id<'page'>, { extension: boolean }> }

export function viewLinkQueries(sql: Statements) {
  return {
    /** null: does not exist. */
    viewLink(id: Id<'viewLink'>): AccessViewLink | null {
      const row = sql.one('SELECT interface_id, is_on FROM view_links WHERE id = ?', id);
      if (!row) return null;
      const pages = sql.all('SELECT page_id, extension FROM view_link_pages WHERE link_id = ?', id).map((page) => [page['page_id'] as Id<'page'>, { extension: page['extension'] === 1 }] as const);
      return { interfaceId: row['interface_id'] as Id<'interface'>, isOn: row['is_on'] === 1, pages: new Map(pages) };
    },
  };
}
