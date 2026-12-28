import { AppError, extensionManifestSchema } from '@sharetable/shared';
import type { ExtensionFiles, ExtensionManifest, ExtensionUse, Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';

type ExtensionId = Id<'extension'>;
export interface StoredExtension {
  id: ExtensionId; name: string; description: string; revision: number; changedBy: Id<'user'> | null; changedAt: string; deletedAt: string | null;
  newest: number | null; /** The draft is what was published last. */ isPublished: boolean;
}
const EXTENSION = `SELECT e.id, e.name, e.description, e.revision, e.changed_by, e.changed_at, e.deleted_at, v.version AS newest, v.files IS e.files AS is_published
  FROM extensions e LEFT JOIN extension_versions v ON v.extension_id = e.id AND v.version = (SELECT max(version) FROM extension_versions WHERE extension_id = e.id) WHERE e.workspace_id = ?`;
const extensionFrom = (row: Row): StoredExtension => ({
  id: row['id'] as ExtensionId, name: String(row['name']), description: String(row['description']), revision: Number(row['revision']),
  changedBy: row['changed_by'] as Id<'user'> | null, changedAt: String(row['changed_at']), deletedAt: row['deleted_at'] as string | null,
  newest: row['newest'] === null ? null : Number(row['newest']), isPublished: row['is_published'] === 1,
});


/** With those in the trash. */
export const storedExtensions = (db: Database, workspaceId: Id<'workspace'>): StoredExtension[] =>
  prepared(db, `${EXTENSION} ORDER BY e.name COLLATE NOCASE, e.id`).all(workspaceId).map(extensionFrom);
/** One of another workspace is as unknown as one that never was. */
export function storedExtension(db: Database, workspaceId: Id<'workspace'>, id: ExtensionId, where: 'live' | 'trash' = 'live'): StoredExtension {
  const row = prepared(db, `${EXTENSION} AND e.id = ?`).get(workspaceId, id);
  const found = row && extensionFrom(row);
  if (!found || (found.deletedAt === null) !== (where === 'live')) throw new AppError('notFound', 'This extension does not exist');
  return found;
}

/** The files of the draft as they are stored. */
export const draftOf = (db: Database, id: ExtensionId): string => String(prepared(db, 'SELECT files FROM extensions WHERE id = ?').get(id)?.['files']);

export interface StoredVersion { version: number; note: string; publishedBy: Id<'user'> | null; publishedAt: string; manifest: ExtensionManifest | null }
const versionFrom = (row: Row): StoredVersion => ({ version: Number(row['version']), note: String(row['note']), publishedBy: row['published_by'] as Id<'user'> | null, publishedAt: String(row['published_at']), manifest: manifestIn(row) });
/** null: an older program saved it, and it can't be read any more. */
function manifestIn(row: Row): ExtensionManifest | null {
  const parsed = extensionManifestSchema.safeParse(JSON.parse(String(row['manifest'])));
  return parsed.success ? parsed.data : null;
}
/** The newest first. */
export const storedVersions = (db: Database, id: ExtensionId): StoredVersion[] =>
  prepared(db, 'SELECT version, note, published_by, published_at, manifest FROM extension_versions WHERE extension_id = ? ORDER BY version DESC').all(id).map(versionFrom);
export function storedVersion(db: Database, id: ExtensionId, version: number): StoredVersion & { files: string } {
  const row = prepared(db, 'SELECT version, note, published_by, published_at, manifest, files FROM extension_versions WHERE extension_id = ? AND version = ?').get(id, version);
  if (!row) throw new AppError('notFound', 'This version does not exist');
  return { ...versionFrom(row), files: String(row['files']) };
}
export const filesIn = (stored: string): ExtensionFiles => JSON.parse(stored) as ExtensionFiles;

/** A published version of an extension that is there, in the workspace of the base. Everything that a page or a place gets of an extension comes through here. */
const USED = `FROM bases b JOIN extensions e ON e.workspace_id = b.workspace_id JOIN extension_versions v ON v.extension_id = e.id
  WHERE b.id = ?1 AND e.id = ?2 AND e.deleted_at IS NULL AND (?3 IS NULL OR v.version = ?3) ORDER BY v.version DESC LIMIT 1`;
interface UsedVersion { name: string; version: number; manifest: ExtensionManifest }
type Choice = Pick<ExtensionUse, 'extensionId' | 'version'>;
/** null: none is chosen, it is gone, or it never was in this workspace. */
export function usedVersion(db: Database, baseId: Id<'base'>, { extensionId, version }: Choice): UsedVersion | null {
  const row = extensionId === null ? undefined : prepared(db, `SELECT e.name, v.version, v.manifest ${USED}`).get(baseId, extensionId, version === 'newest' ? null : version);
  const manifest = row ? manifestIn(row) : null;
  return row && manifest ? { name: String(row['name']), version: Number(row['version']), manifest } : null;
}
export function usedCode(db: Database, baseId: Id<'base'>, { extensionId, version }: Choice): (UsedVersion & { code: string; css: string }) | null {
  const used = usedVersion(db, baseId, { extensionId, version });
  const row = used && prepared(db, `SELECT v.code, v.css ${USED}`).get(baseId, extensionId, used.version);
  return used && row ? { ...used, code: String(row['code']), css: String(row['css']) } : null;
}
/** The base of each page and each place that has this extension, also of drafts. */
export const basesUsing = (db: Database, id: ExtensionId): Id<'base'>[] => prepared(db, `SELECT i.base_id FROM pages p JOIN interfaces i ON i.id = p.interface_id JOIN bases b ON b.id = i.base_id
    WHERE p.deleted_at IS NULL AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND (json_extract(p.draft, '$.extensionId') = ?1 OR json_extract(p.published, '$.extensionId') = ?1)
  UNION ALL SELECT x.base_id FROM extension_places x JOIN bases b ON b.id = x.base_id WHERE x.deleted_at IS NULL AND b.deleted_at IS NULL AND json_extract(x.config, '$.extensionId') = ?1`)
  .all(id).map((row) => row['base_id'] as Id<'base'>);
export const workspaceOf = (db: Database, baseId: Id<'base'>): Id<'workspace'> => prepared(db, 'SELECT workspace_id FROM bases WHERE id = ?').get(baseId)?.['workspace_id'] as Id<'workspace'>;
