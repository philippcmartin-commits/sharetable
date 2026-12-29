import type { Id } from '@toastable/shared';
import type { Statements } from './statements.ts';

/** What the access service has to know of a link to an interface. Password and end are checked where it is opened. */
interface AccessViewLink {
  interfaceId: Id<'interface'>; isOn: boolean; /** `extension`: a page that runs one is open too. */ pages: ReadonlyMap<Id<'page'>, { extension: boolean }>;
  /** Both only while the installation allows it. */ mayChange: boolean; mayDelete: boolean;
}

export function viewLinkQueries(sql: Statements) {
  return {
    /** null: does not exist. */
    viewLink(id: Id<'viewLink'>): AccessViewLink | null {
      const row = sql.one("SELECT interface_id, is_on, may_change, may_delete, (SELECT value FROM settings WHERE key = 'viewLinksMayChange') AS allowed FROM view_links WHERE id = ?", id);
      if (!row) return null;
      const pages = sql.all('SELECT page_id, extension FROM view_link_pages WHERE link_id = ?', id).map((page) => [page['page_id'] as Id<'page'>, { extension: page['extension'] === 1 }] as const);
      // Anything but a plain yes is a no.
      const mayChange = row['allowed'] === 'true' && row['may_change'] === 1;
      return { interfaceId: row['interface_id'] as Id<'interface'>, isOn: row['is_on'] === 1, pages: new Map(pages), mayChange, mayDelete: mayChange && row['may_delete'] === 1 };
    },
  };
}
