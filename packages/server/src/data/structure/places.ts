import { newId } from '@toastable/shared';
import type { BodyOf, Id, Scope, TrashedPlace } from '@toastable/shared';
import { inTransaction } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import { needOwnPictures, storedLook } from '../looks/rows.ts';
import { storedInterfaces } from '../pages/stored.ts';
import { refuseReadOnly } from '../records/request.ts';
import { closeViewLinks } from '../viewLinks/rows.ts';
import { missing, needPlace, nextPosition, notAllowed } from './request.ts';
import type { Builder, StructureContext } from './request.ts';

const now = (context: StructureContext): string => new Date(context.clock()).toISOString();
const inWorkspace = (id: Id<'workspace'>): Scope => ({ level: 'workspace', id });
const inBase = (id: Id<'base'>): Scope => ({ level: 'base', id });
const basesOf = ({ db }: StructureContext, id: Id<'workspace'>): Id<'base'>[] => prepared(db, 'SELECT id FROM bases WHERE workspace_id = ? AND arriving = 0').all(id).map((row) => row['id'] as Id<'base'>);
/** Bases that leave or come back with their workspace. Coming back works out everything, because results can depend on the time. */
const refresh = ({ store }: StructureContext, bases: readonly Id<'base'>[], by: Id<'user'> | null): void => { for (const id of bases) store.structure(id, () => ({ value: undefined, everything: true }), by); };

/** For the jobs of the server. Without those in the trash. */
export const liveBases = (db: StructureContext['db']): Id<'base'>[] =>
  prepared(db, 'SELECT b.id FROM bases b JOIN workspaces w ON w.id = b.workspace_id WHERE b.deleted_at IS NULL AND w.deleted_at IS NULL ORDER BY b.id').all().map((row) => row['id'] as Id<'base'>);

/** Whoever makes a workspace owns it. */
export function createWorkspace(context: StructureContext, { gate, may, made }: Builder, name: string): { id: Id<'workspace'> } {
  refuseReadOnly(gate);
  if (!may('users.manage', null) || !gate.userId) throw notAllowed();
  const { db } = context;
  const id = newId('workspace');
  const owner = gate.userId;
  inTransaction(db, () => {
    prepared(db, 'INSERT INTO workspaces (id, name, position, created_at) VALUES (?, ?, ?, ?)').run(id, name, nextPosition(db, 'workspaces', ''), now(context));
    prepared(db, "INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_by, created_at) VALUES (?, 'user', ?, 'workspace', ?, 'owner', ?, ?)")
      .run(newId('grant'), owner, id, owner, now(context));
    made?.(id);
  });
  return { id };
}
export function updateWorkspace(context: StructureContext, builder: Builder, id: Id<'workspace'>, name: string): void {
  needPlace(builder, 'base.manage', inWorkspace(id));
  prepared(context.db, 'UPDATE workspaces SET name = ? WHERE id = ?').run(name, id);
}
export function removeWorkspace(context: StructureContext, builder: Builder, id: Id<'workspace'>): void {
  needPlace(builder, 'access.manage', inWorkspace(id));
  inTransaction(context.db, () => { prepared(context.db, 'UPDATE workspaces SET deleted_at = ? WHERE id = ?').run(now(context), id); });
  refresh(context, basesOf(context, id), builder.gate.userId);
}

export function createBase(context: StructureContext, builder: Builder, workspaceId: Id<'workspace'>, { name, timeZone }: { name: string; timeZone: string }): { id: Id<'base'> } {
  needPlace(builder, 'base.manage', inWorkspace(workspaceId));
  const id = newId('base');
  inTransaction(context.db, () => {
    prepared(context.db, 'INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, workspaceId, name, timeZone, nextPosition(context.db, 'bases', workspaceId), now(context));
    builder.made?.(id);
  });
  return { id };
}
export function updateBase(context: StructureContext, builder: Builder, id: Id<'base'>, { name, timeZone, look }: BodyOf<'updateBase'>): void {
  needPlace(builder, 'base.manage', inBase(id));
  context.store.structure(id, (db) => {
    needOwnPictures(db, id, look, ['look']);
    prepared(db, 'UPDATE bases SET name = coalesce(?, name), time_zone = coalesce(?, time_zone) WHERE id = ?').run(name ?? null, timeZone ?? null, id);
    if (look !== undefined) prepared(db, 'UPDATE bases SET look = ? WHERE id = ?').run(storedLook(look), id);
    return { value: undefined };
  }, builder.gate.userId);
}
export function removeBase(context: StructureContext, builder: Builder, id: Id<'base'>): void {
  needPlace(builder, 'access.manage', inBase(id));
  context.store.structure(id, (db, at) => { prepared(db, 'UPDATE bases SET deleted_at = ? WHERE id = ?').run(at, id); return { value: undefined }; }, builder.gate.userId);
}

/** Workspaces and bases in the trash that the person could restore. */
export function listTrashedPlaces({ db }: StructureContext, { mayInTrash }: Builder): TrashedPlace[] {
  const place = (kind: 'workspace' | 'base') => (row: Record<string, unknown>): TrashedPlace[] => {
    const scope = { level: kind, id: row['id'] } as Scope;
    return mayInTrash('access.manage', scope) ? [{ id: row['id'] as TrashedPlace['id'], kind, name: String(row['name']), deletedAt: String(row['deleted_at']) }] : [];
  };
  return [
    ...prepared(db, 'SELECT id, name, deleted_at FROM workspaces WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC').all().flatMap(place('workspace')),
    ...prepared(db, 'SELECT b.id, b.name, b.deleted_at FROM bases b JOIN workspaces w ON w.id = b.workspace_id WHERE b.deleted_at IS NOT NULL AND b.arriving = 0 AND w.deleted_at IS NULL ORDER BY b.deleted_at DESC')
      .all().flatMap(place('base')),
  ];
}
/** Needs the permission that deleting needed. A base comes back only into a workspace that is there. */
export function restorePlace(context: StructureContext, builder: Builder, id: TrashedPlace['id']): void {
  refuseReadOnly(builder.gate);
  const found = listTrashedPlaces(context, builder).find((place) => place.id === id);
  if (!found) throw missing();
  if (found.kind === 'workspace') {
    const bases = basesOf(context, id as Id<'workspace'>);
    inTransaction(context.db, () => {
      prepared(context.db, 'UPDATE workspaces SET deleted_at = NULL WHERE id = ?').run(id);
      for (const baseId of bases) closeForeignLinks(context, builder, baseId);
    });
    refresh(context, bases, builder.gate.userId);
    return;
  }
  context.store.structure(id as Id<'base'>, (db) => {
    prepared(db, 'UPDATE bases SET deleted_at = NULL WHERE id = ?').run(id);
    closeForeignLinks(context, builder, id as Id<'base'>);
    return { value: undefined };
  }, builder.gate.userId);
}
/** Bringing something back shows it to everybody with a link again. Somebody who may not share it brings it back without that. */
function closeForeignLinks({ db }: StructureContext, { may }: Builder, baseId: Id<'base'>): void {
  for (const { id } of storedInterfaces(db, baseId)) if (!may('interface.share', { level: 'interface', id })) closeViewLinks(db, id, null);
}
