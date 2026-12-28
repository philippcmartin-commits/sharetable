import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { SnapshotSummary } from '@sharetable/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { hourly } from '../../src/app/jobs.ts';
import { snapshotOffice } from './snapshotOffice.ts';
import type { SnapshotOffice } from './snapshotOffice.ts';

const [HOUR, DAY] = [3_600_000, 86_400_000];
let s: SnapshotOffice;
beforeEach(async () => { s = await snapshotOffice(); }, 30_000);
const round = async (): Promise<void> => { const problems: unknown[] = []; await hourly(s.running.parts, (job, error) => { problems.push([job, error]); }); expect(problems).toEqual([]); };
const list = async (): Promise<SnapshotSummary[]> => (await s.must('ada', 'GET', s.all)).snapshots;
const reasons = async (): Promise<string[]> => (await list()).map((one) => one.reason);
const keep = (snapshotsKept: number): void => { s.db.prepare("INSERT INTO settings (key, value) VALUES ('snapshotsKept', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(String(snapshotsKept)); };

describe('by itself', () => {
  it('takes one a day, and only if something changed', async () => {
    await round();
    expect(await reasons()).toEqual(['daily']);
    await s.add(s.tasks, { [s.name]: 'New' });
    await s.later(HOUR);
    await round();
    expect(await reasons()).toEqual(['daily']);
    await s.later(23 * HOUR);
    await round();
    expect(await reasons()).toEqual(['daily', 'daily']);
    await s.later(DAY);
    await round();
    expect(await reasons(), 'nothing changed').toHaveLength(2);
    // Nothing of this has an event.
    await s.must('ada', 'PATCH', `${s.inBase}/tables/${s.tasks}`, { name: 'Jobs' });
    await round();
    expect(await reasons()).toHaveLength(3);
    await s.later(DAY);
    await s.must('ada', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${s.name}`, { field: { default: { is: 'value', value: 'Draft' } } });
    await round();
    expect(await reasons(), 'another default value').toHaveLength(4);
    await s.later(DAY);
    await round();
    await s.add(s.log, { [s.entry]: 'Later' });
    await round();
    expect(await reasons()).toHaveLength(5);
    expect(s.db.prepare("SELECT count(*) AS n FROM moves WHERE user_id IS NOT NULL").get()).toEqual({ n: 0 });
  });
  it('keeps as many as the setting says, and every one that a person took', async () => {
    keep(2);
    await s.take('Mine');
    for (let day = 0; day < 4; day += 1) { await s.later(DAY); await s.add(s.tasks, { [s.name]: `Day ${day}` }); await round(); }
    const left = await list();
    expect(left.map((one) => one.reason)).toEqual(['daily', 'daily', 'person']);
    expect(left[0]?.records).toBe(4);
    expect(readdirSync(join(s.folder, 'snapshots')).sort()).toEqual(left.map((one) => one.id).sort());
    keep(0);
    await s.later(DAY);
    await s.add(s.tasks, { [s.name]: 'More' });
    await round();
    expect(await reasons()).toEqual(['person']);
  });
  it('takes one with a table before that is deleted for good', async () => {
    await s.add(s.log, { [s.entry]: 'Important' });
    await round();
    await s.must('ada', 'DELETE', `${s.inBase}/tables/${s.log}`);
    await s.later(31 * DAY);
    await round();
    expect(s.db.prepare('SELECT 1 FROM tables WHERE id = ?').get(s.log)).toBeUndefined();
    const last = (await list()).find((one) => one.reason === 'purge');
    expect(last).toMatchObject({ tables: 2, records: 1 });
    const copy = await s.restore(last!.id);
    const table = (await s.tableIn(copy, 'Log'))!;
    expect((await s.must('ada', 'POST', `/bases/${copy}/tables/${table.id}/records/query`, {})).records).toHaveLength(1);
  });
  it('keeps the table a week longer if that fails, but not for ever', async () => {
    await s.must('ada', 'DELETE', `${s.inBase}/tables/${s.log}`);
    await s.later(31 * DAY);
    // Full: whatever is written is too much.
    s.db.prepare("INSERT INTO settings (key, value) VALUES ('storageMaxGb', '1')").run();
    s.db.prepare("INSERT INTO exports (id, table_id, user_id, filename, storage_name, status, record_count, size, field_ids, rights, created_at, expires_at) VALUES ('expAAAAAAAAAAAAAA', ?, ?, 'x', 'x', 'ready', 1, 2000000000, '[]', '', 't', '2099')")
      .run(s.tasks, s.people.get('guest')!);
    await round();
    expect(s.db.prepare('SELECT 1 FROM tables WHERE id = ?').get(s.log)).toBeDefined();
    expect(s.db.prepare("SELECT DISTINCT problem FROM moves WHERE kind = 'snapshot'").all()).toEqual([{ problem: 'noSpace' }]);
    expect(readdirSync(join(s.folder, 'snapshots'))).toEqual([]);
    await s.later(7 * DAY);
    await round();
    expect(s.db.prepare('SELECT 1 FROM tables WHERE id = ?').get(s.log)).toBeUndefined();
  });
  it('forgets those of a base that was deleted for good', async () => {
    await s.take();
    await s.must('ada', 'DELETE', s.inBase);
    await s.later(31 * DAY);
    await round();
    expect(s.db.prepare('SELECT count(*) AS n FROM snapshots').get()).toEqual({ n: 0 });
    expect(readdirSync(join(s.folder, 'snapshots'))).toEqual([]);
  });
});
