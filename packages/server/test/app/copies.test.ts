import { beforeAll, expect, it } from 'vitest';
import type { CopiesMessage } from '../../src/app/parent.ts';
import { tellCopies } from '../../src/app/copies.ts';
import { copiesNow } from '../../src/data/backups/copies.ts';
import { snapshotOffice } from '../moving/snapshotOffice.ts';
import type { SnapshotOffice } from '../moving/snapshotOffice.ts';

let s: SnapshotOffice;
beforeAll(async () => { s = await snapshotOffice(); }, 30_000);
const withFolder = (change: string): void => { s.db.exec(change); };

it('says when backups and snapshots were made, and only when something is different', async () => {
  const told: CopiesMessage['copies'][] = [];
  const look = tellCopies(() => copiesNow(s.db), (copies) => { told.push(copies); });
  look();
  look();
  expect(told).toEqual([{ folders: [], bases: [] }]);

  await s.add(s.tasks, { [s.name]: 'Salary of Zoe' });
  await s.take('Before Zoe leaves');
  look();
  look();
  const at = expect.stringMatching(/^2026-.*Z$/) as string;
  expect(told.slice(1)).toEqual([{ folders: [], bases: [{ id: s.base, name: 'Work', snapshots: [{ at, isByHand: true }] }] }]);
  // Nothing that somebody wrote inside of the base, and not the name they gave the snapshot.
  for (const secret of ['Zoe', 'Tasks', 'Salary']) expect(JSON.stringify(told)).not.toContain(secret);

  withFolder(`INSERT INTO backup_folders (id, path, position, added_at) VALUES ('a', 'E:\\Backups', 0, '2026-12-01T00:00:00.000Z')`);
  look();
  expect(told.at(-1)?.folders).toEqual([{ path: 'E:\\Backups', good: null, copies: 0, damaged: 0, problem: null }]);
  withFolder(`UPDATE backup_folders SET good_at = '2026-12-14T03:00:00.000Z', good_bytes = 2048, good_encrypted = 1, copies = 4, damaged_copies = 1, tried_at = 'x', problem = 'folderMissing', problem_since = 'x'`);
  look();
  expect(told.at(-1)?.folders).toEqual([{ path: 'E:\\Backups', good: { at: '2026-12-14T03:00:00.000Z', bytes: 2048 }, copies: 4, damaged: 1, problem: 'folderMissing' }]);
  // A stick that is out is tried every few minutes. That is no news.
  withFolder("UPDATE backup_folders SET tried_at = 'y'");
  look();
  expect(told).toHaveLength(4);
});
it('has the newest three of each base, the base with the newest first, and none from the trash', async () => {
  const other = (await s.must('ada', 'POST', `/workspaces/${s.workspaceId}/bases`, { name: 'Clients', timeZone: 'UTC' })).id as string;
  const add = (base: string, id: string, reason: string, at: string): void => {
    s.db.prepare("INSERT INTO snapshots (id, base_id, name, reason, taken_at, size, table_count, record_count, events_seq, structure) VALUES (?, ?, 'x', ?, ?, 1, 1, 1, 0, '')").run(id, base, reason, at);
  };
  for (const [day, reason] of [[1, 'daily'], [2, 'person'], [3, 'purge'], [4, 'daily']] as const) add(other, `snp${day}`, reason, `2027-01-0${day}T00:00:00.000Z`);
  const { bases } = copiesNow(s.db);
  expect(bases.map(({ name }) => name)).toEqual(['Clients', 'Work']);
  expect(bases[0]?.snapshots).toEqual([[4, false], [3, false], [2, true]].map(([day, isByHand]) => ({ at: `2027-01-0${String(day)}T00:00:00.000Z`, isByHand })));
  s.db.prepare("UPDATE bases SET deleted_at = '2027-01-05' WHERE id = ?").run(other);
  expect(copiesNow(s.db).bases.map(({ name }) => name)).toEqual(['Work']);
  s.db.prepare("UPDATE workspaces SET deleted_at = '2027-01-05'").run();
  expect(copiesNow(s.db).bases).toEqual([]);
});
