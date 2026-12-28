import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import type { Database } from '../../src/db/open.ts';

/** Writes a link to look at pages directly, so that a test doesn't depend on the code that makes one. */
export const pageLinks = (db: Database) => (interfaceId: Id<'interface'>, keptBy: Id<'user'>, pages: { pageId: Id<'page'>; extension?: boolean }[]): Id<'viewLink'> => {
  const id = newId('viewLink');
  db.prepare("INSERT INTO view_links (id, interface_id, name, secret_hash, kept_by, created_at) VALUES (?, ?, 'Link', ?, ?, 't')").run(id, interfaceId, id, keptBy);
  for (const { pageId, extension = false } of pages) db.prepare("INSERT INTO view_link_pages (link_id, page_id, extension, approved) VALUES (?, ?, ?, '')").run(id, pageId, extension ? 1 : 0);
  return id;
};
