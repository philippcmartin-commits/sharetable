import type { Id, UsableExtension, UsableVersions } from '@sharetable/shared';
import { prepared } from '../memory/statements.ts';
import { storedInterfaces } from '../pages/stored.ts';
import { opensBase } from '../structure/describe.ts';
import { missing, notAllowed } from '../structure/request.ts';
import type { Builder } from '../structure/request.ts';
import { storedExtension, storedExtensions, storedVersions, workspaceOf } from './stored.ts';
import type { Database } from '../../db/open.ts';

/** Somebody who asks what they could place in this base. */
type Asking = Pick<Builder, 'gate' | 'may'> & { db: Database; baseId: Id<'base'> };

/**
 * Whoever has only an interface doesn't learn which extensions there are, even if they build that interface: without a table that they can open they could connect
 * none. A role on one table is enough, as for everything else that is built.
 */
function needBuilder(asking: Asking): void {
  const { db, baseId, may } = asking;
  const base = { level: 'base', id: baseId } as const;
  if (prepared(db, 'SELECT 1 FROM bases WHERE id = ? AND deleted_at IS NULL').get(baseId) === undefined) throw missing();
  const builds = may('schema.manage', base) || may('interface.edit', base) || storedInterfaces(db, baseId).some(({ id }) => may('interface.edit', { level: 'interface', id }));
  if (!may('record.read', base) && !(builds && opensBase({ db }, asking, baseId))) throw missing();
  if (!builds) throw notAllowed();
}
export function listUsable(asking: Asking): UsableExtension[] {
  needBuilder(asking);
  const { db, baseId } = asking;
  return storedExtensions(db, workspaceOf(db, baseId)).flatMap(({ id, name, description, deletedAt }) => {
    const [newest] = deletedAt === null ? storedVersions(db, id) : [];
    return newest?.manifest ? [{ id, name, description, newest: newest.version, manifest: newest.manifest }] : [];
  });
}
export function readUsable(asking: Asking, id: Id<'extension'>): UsableVersions {
  needBuilder(asking);
  const { db, baseId } = asking;
  const { name } = storedExtension(db, workspaceOf(db, baseId), id);
  const versions = storedVersions(db, id).flatMap(({ version, note, publishedAt, manifest }) => (manifest ? [{ version, note, publishedAt, manifest }] : []));
  // One that was never published is only known to those who write it.
  if (versions.length === 0) throw missing();
  return { id, name, versions };
}
