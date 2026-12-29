import { AppError, interfaceLookSchema, interfaceNavigationSchema, interfacePictureSchema, pageConfigSchema } from '@toastable/shared';
import type { Id, InterfaceLook, InterfaceNavigation, InterfacePicture, PageConfig, PageType } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import { readLook } from '../looks/rows.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';

export interface StoredInterface { id: Id<'interface'>; name: string; description: string; picture: InterfacePicture; look: InterfaceLook | null; navigation: InterfaceNavigation | null }
/** `draft` and `published` as they are stored, so that two of them can be compared. */
export interface StoredPage {
  id: Id<'page'>; interfaceId: Id<'interface'>; name: string; draft: string; revision: number;
  /** null: nobody but builders sees the page. */ published: string | null; publishedAt: string | null; publishedBy: Id<'user'> | null;
}
const INTERFACE = 'SELECT id, name, description, icon, color, look, navigation FROM interfaces';
const interfaceFrom = (row: Row): StoredInterface => ({
  id: row['id'] as Id<'interface'>, name: String(row['name']), description: String(row['description']),
  picture: interfacePictureSchema.safeParse({ icon: row['icon'], color: row['color'] }).data ?? null,
  look: readLook(interfaceLookSchema, row['look']), navigation: interfaceNavigationSchema.safeParse(row['navigation']).data ?? null,
});
const PAGE = 'SELECT id, interface_id, name, draft, revision, published, published_at, published_by FROM pages';
const pageFrom = (row: Row): StoredPage => ({
  id: row['id'] as Id<'page'>, interfaceId: row['interface_id'] as Id<'interface'>, name: String(row['name']), draft: String(row['draft']), revision: Number(row['revision']),
  published: row['published'] as string | null, publishedAt: row['published_at'] as string | null, publishedBy: row['published_by'] as Id<'user'> | null,
});


/** In the order in which people see them. */
export const storedInterfaces = (db: Database, baseId: Id<'base'>): StoredInterface[] =>
  prepared(db, `${INTERFACE} WHERE base_id = ? AND deleted_at IS NULL ORDER BY position, id`).all(baseId).map(interfaceFrom);
export const storedPages = (db: Database, interfaceId: Id<'interface'>): StoredPage[] =>
  prepared(db, `${PAGE} WHERE interface_id = ? AND deleted_at IS NULL ORDER BY position, id`).all(interfaceId).map(pageFrom);
/** One of another base is as unknown as one in the trash. */
export function storedInterface(db: Database, baseId: Id<'base'>, id: Id<'interface'>): StoredInterface {
  const row = prepared(db, `${INTERFACE} WHERE id = ? AND base_id = ? AND deleted_at IS NULL`).get(id, baseId);
  if (!row) throw new AppError('notFound', 'This interface does not exist');
  return interfaceFrom(row);
}
export function pageOf(db: Database, interfaceId: Id<'interface'>, id: Id<'page'>): StoredPage | null {
  const row = prepared(db, `${PAGE} WHERE id = ? AND interface_id = ? AND deleted_at IS NULL`).get(id, interfaceId);
  return row ? pageFrom(row) : null;
}
export function storedPage(db: Database, interfaceId: Id<'interface'>, id: Id<'page'>): StoredPage {
  const page = pageOf(db, interfaceId, id);
  if (!page) throw new AppError('notFound', 'This page does not exist');
  return page;
}

/** Where an address says something is, for the check before every request. What is above it can still be in the trash. */
export const pagePlaces = (db: Database) => ({
  baseOfInterface: (id: Id<'interface'>): Id<'base'> | null => (prepared(db, 'SELECT base_id FROM interfaces WHERE id = ? AND deleted_at IS NULL').get(id)?.['base_id'] ?? null) as Id<'base'> | null,
  interfaceOf: (id: Id<'page'>): Id<'interface'> | null => (prepared(db, 'SELECT interface_id FROM pages WHERE id = ? AND deleted_at IS NULL').get(id)?.['interface_id'] ?? null) as Id<'interface'> | null,
});

/** null: an older version saved it, and it can't be read any more. */
export function readConfig(text: string | null): PageConfig | null {
  const parsed = text === null ? null : pageConfigSchema.safeParse(JSON.parse(text));
  return parsed?.success ? parsed.data : null;
}
/** Without reading the rest, for lists of many pages. */
export const typeIn = (text: string): PageType => (JSON.parse(text) as { type: PageType }).type;
