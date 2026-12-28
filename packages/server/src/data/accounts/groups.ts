import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';

interface GroupRow { id: Id<'group'>; name: string; createdAt: string }
const toGroup = (row: Record<string, unknown>): GroupRow => ({ id: row['id'] as Id<'group'>, name: String(row['name']), createdAt: String(row['created_at']) });

export function groupsTable(db: Database) {
  const all = db.prepare('SELECT * FROM groups ORDER BY name COLLATE NOCASE');
  const byId = db.prepare('SELECT * FROM groups WHERE id = ?');
  const byName = db.prepare('SELECT * FROM groups WHERE name = ?');
  const add = db.prepare('INSERT INTO groups (id, name, created_at) VALUES (?, ?, ?)');
  const rename = db.prepare('UPDATE groups SET name = ? WHERE id = ?');
  const remove = db.prepare('DELETE FROM groups WHERE id = ?');
  const members = db.prepare('SELECT user_id FROM group_members WHERE group_id = ? ORDER BY user_id');
  const ofUser = db.prepare('SELECT group_id FROM group_members WHERE user_id = ? ORDER BY group_id');
  const join = db.prepare('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)');
  const leave = db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?');
  const leaveAll = db.prepare('DELETE FROM group_members WHERE user_id = ?');
  return {
    list: (): GroupRow[] => all.all().map(toGroup),
    byId(id: Id<'group'>): GroupRow | null { const row = byId.get(id); return row ? toGroup(row) : null; },
    byName(name: string): GroupRow | null { const row = byName.get(name); return row ? toGroup(row) : null; },
    add(group: GroupRow): void { add.run(group.id, group.name, group.createdAt); },
    rename(id: Id<'group'>, name: string): void { rename.run(name, id); },
    /** Members go with it. Grants and rules of the group: `holders.removePrincipal`. */
    remove(id: Id<'group'>): void { remove.run(id); },
    members: (id: Id<'group'>): Id<'user'>[] => members.all(id).map((row) => row['user_id'] as Id<'user'>),
    ofUser: (userId: Id<'user'>): Id<'group'>[] => ofUser.all(userId).map((row) => row['group_id'] as Id<'group'>),
    join(id: Id<'group'>, userId: Id<'user'>): void { join.run(id, userId); },
    leave(id: Id<'group'>, userId: Id<'user'>): void { leave.run(id, userId); },
    leaveAll(userId: Id<'user'>): void { leaveAll.run(userId); },
  };
}
