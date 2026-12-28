import { AppError, newId, phrase } from '@sharetable/shared';
import type { BodyOf, CodeProblem, ExtensionDraft, ExtensionFiles, ExtensionList, ExtensionPreview, ExtensionSummary, ExtensionVersionFiles, ExtensionVersionSummary, Id, Said, SavedExtension } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { personOf } from '../automations/stored.ts';
import { prepared } from '../memory/statements.ts';
import { needRevision } from '../structure/request.ts';
import { translate } from './kit.ts';
import { starterFiles } from './starter.ts';
import { basesUsing, draftOf, filesIn, storedExtension, storedExtensions, storedVersion, storedVersions } from './stored.ts';
import type { StoredExtension, StoredVersion } from './stored.ts';

type ExtensionId = Id<'extension'>;
/** Somebody who writes extensions in this workspace. The route has checked it. */
export interface Writing { db: Database; now(): string; workspaceId: Id<'workspace'>; userId: Id<'user'> }

const summaryOf = (db: Database, { id, name, description, newest, isPublished, changedAt, changedBy }: StoredExtension): ExtensionSummary =>
  ({ id, name, description, newest, hasChanges: !isPublished, changedAt, changedBy: personOf(db, changedBy) });
export function listExtensions({ db, workspaceId }: Writing): ExtensionList {
  const all = storedExtensions(db, workspaceId);
  return {
    extensions: all.filter((one) => one.deletedAt === null).map((one) => summaryOf(db, one)),
    trash: all.flatMap(({ id, name, deletedAt }) => (deletedAt === null ? [] : [{ id, name, deletedAt }])),
  };
}
export function readExtension({ db, workspaceId }: Writing, id: ExtensionId): ExtensionDraft {
  const stored = storedExtension(db, workspaceId, id);
  return { ...summaryOf(db, stored), files: filesIn(draftOf(db, id)), revision: String(stored.revision), usedIn: basesUsing(db, id).length };
}

/** Without `files` something small that works. `made` is told the ID inside the transaction. */
export function createExtension({ db, now, workspaceId, userId }: Writing, { name, description, files }: BodyOf<'createExtension'> & { files?: ExtensionFiles }, made: (id: ExtensionId) => void): ExtensionId {
  const id = newId('extension');
  inTransaction(db, () => {
    prepared(db, 'INSERT INTO extensions (id, workspace_id, name, description, files, changed_by, changed_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)')
      .run(id, workspaceId, name, description, JSON.stringify(files ?? starterFiles({ name, description })), userId, now());
    made(id);
  });
  return id;
}
/** What is left out stays as it is. What was published stays in any case. */
export function updateExtension({ db, now, workspaceId, userId }: Writing, id: ExtensionId, { name, description, files, ifRevision }: BodyOf<'updateExtension'>): void {
  inTransaction(db, () => {
    const stored = storedExtension(db, workspaceId, id);
    needRevision(ifRevision, () => String(stored.revision));
    prepared(db, 'UPDATE extensions SET name = ?, description = ?, files = ?, revision = revision + 1, changed_by = ?, changed_at = ? WHERE id = ?')
      .run(name ?? stored.name, description ?? stored.description, files ? JSON.stringify(files) : draftOf(db, id), userId, now(), id);
  });
}

export async function previewExtension({ db, workspaceId, userId }: Writing, id: ExtensionId): Promise<ExtensionPreview> {
  storedExtension(db, workspaceId, id);
  return translate(filesIn(draftOf(db, id)), userId, 'preview');
}
/** A problem of all files together has no file, and one of a whole file no line. */
function notYet(first: CodeProblem | undefined): Said {
  if (!first) return phrase('This extension cannot be published yet.');
  const { file, line, text: problem } = first;
  if (!file) return phrase('This extension cannot be published yet. {problem}', { problem });
  return line ? phrase('This extension cannot be published yet. {file}, line {line}: {problem}', { file, line: String(line), problem }) : phrase('This extension cannot be published yet. {file}: {problem}', { file, problem });
}
/** Exactly the draft that the person has seen. `stillMay`: asked again after translating, which takes a moment. `made` is told the version inside the transaction. */
export async function publishExtension({ db, now, workspaceId, userId }: Writing, id: ExtensionId, { ifRevision, note }: BodyOf<'publishExtension'>, { stillMay, made }: { stillMay(): void; made(version: number): void }): Promise<void> {
  const seen = (): StoredExtension => {
    const stored = storedExtension(db, workspaceId, id);
    needRevision(ifRevision, () => String(stored.revision));
    return stored;
  };
  seen();
  const translated = await translate(filesIn(draftOf(db, id)), userId, 'publish');
  if (!translated.ok) {
    throw new AppError('invalidValue', notYet(translated.problems[0]), { path: ['files'] });
  }
  stillMay();
  inTransaction(db, () => {
    const version = (seen().newest ?? 0) + 1;
    prepared(db, 'INSERT INTO extension_versions (extension_id, version, files, code, css, manifest, note, published_by, published_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, version, draftOf(db, id), translated.code, translated.css, JSON.stringify(translated.manifest), note, userId, now());
    made(version);
  });
}

const versionOf = (db: Database, { version, note, publishedAt, publishedBy }: StoredVersion): ExtensionVersionSummary => ({ version, note, publishedAt, publishedBy: personOf(db, publishedBy) });
export function listVersions({ db, workspaceId }: Writing, id: ExtensionId): ExtensionVersionSummary[] {
  storedExtension(db, workspaceId, id);
  return storedVersions(db, id).map((one) => versionOf(db, one));
}
export function readVersion({ db, workspaceId }: Writing, id: ExtensionId, version: number): ExtensionVersionFiles {
  storedExtension(db, workspaceId, id);
  const stored = storedVersion(db, id, version);
  return { ...versionOf(db, stored), files: filesIn(stored.files) };
}
/** The versions stay as they are. Published again, the old files are the newest version. */
export function draftFromVersion(writing: Writing, id: ExtensionId, version: number, { ifRevision }: BodyOf<'draftFromVersion'>): void {
  updateExtension(writing, id, { files: readVersion(writing, id, version).files, ifRevision });
}
export function extensionFile({ db, workspaceId }: Writing, id: ExtensionId): SavedExtension {
  const { name, description } = storedExtension(db, workspaceId, id);
  return { format: 'sharetable-extension', version: 1, name, description, files: filesIn(draftOf(db, id)) };
}

/** Pages and places keep its ID, so they work again when it comes back. */
export function removeExtension({ db, now, workspaceId }: Writing, id: ExtensionId): void {
  inTransaction(db, () => { storedExtension(db, workspaceId, id); prepared(db, 'UPDATE extensions SET deleted_at = ? WHERE id = ?').run(now(), id); });
}
export function restoreExtension({ db, workspaceId }: Writing, id: ExtensionId): void {
  inTransaction(db, () => { storedExtension(db, workspaceId, id, 'trash'); prepared(db, 'UPDATE extensions SET deleted_at = NULL WHERE id = ?').run(id); });
}
