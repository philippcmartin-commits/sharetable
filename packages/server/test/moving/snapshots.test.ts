import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SnapshotSummary } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { hourly } from '../../src/app/jobs.ts';
import { storedBytes } from '../../src/data/files/storage.ts';
import { refused } from '../automationApi/office.ts';
import { filesIn } from './parcels.ts';
import { snapshotOffice } from './snapshotOffice.ts';
import type { SnapshotOffice } from './snapshotOffice.ts';

const DAY = 86_400_000;
let s: SnapshotOffice;
beforeAll(async () => { s = await snapshotOffice(); }, 30_000);
const list = async (): Promise<SnapshotSummary[]> => (await s.must('ada', 'GET', s.all)).snapshots;
const round = async (): Promise<void> => { const problems: unknown[] = []; await hourly(s.running.parts, (job, error) => { problems.push([job, error]); }); expect(problems).toEqual([]); };

describe('a snapshot', () => {
  it('is a base next to the old one after a restore, as it was then', async () => {
    const id = await s.add(s.tasks, { [s.name]: 'House' });
    const snapshot = await s.take('Before the change');
    await s.change(id, { [s.name]: 'Changed' });
    const [one] = await list();
    expect(one).toMatchObject({ id: snapshot, name: 'Before the change', reason: 'person', takenBy: { name: 'Ada' }, tables: 2, records: 1, files: 0 });
    expect(one?.size).toBe(readFileSync(join(s.folder, 'snapshots', snapshot)).length);

    s.db.prepare('INSERT INTO base_ai_instructions (base_id, text) VALUES (?, ?)').run(s.base, 'Dates are delivery dates.');
    const copy = await s.restore(snapshot);
    expect(s.db.prepare('SELECT text FROM base_ai_instructions WHERE base_id = ?').get(copy)).toEqual({ text: 'Dates are delivery dates.' });
    const base = await s.must('ada', 'GET', `/bases/${copy}`);
    expect(base.name).toBe('Work (2026-12-14)');
    const table = (await s.tableIn(copy, 'Tasks'))!;
    const { records } = await s.must('ada', 'POST', `/bases/${copy}/tables/${table.id}/records/query`, {});
    expect(Object.values(records[0].fields)).toContain('House');
    expect(await s.column(s.tasks, s.name)).toEqual(['Changed']);
    expect((await s.must('ada', 'GET', `/bases/${copy}/arrival`)).counts).toContainEqual({ what: 'records', there: 1, here: 1 });
    await refused(s.send('ada', 'GET', `${s.inBase}/arrival`), 'notFound');
  });
  it('brings automations that send emails back as drafts, and says so', async () => {
    // Nobody listens there, and nothing is sent.
    await s.must('ada', 'PUT', '/mail-server', { host: '127.0.0.1', port: 1, encryption: 'none', user: null, sender: { address: 'tables@example.com', name: 'Tables' } });
    const steps = [{ id: 'stp00000000000001', description: '', type: 'sendEmail', to: { k: 'value', value: 'kim@example.com' }, cc: null, replyTo: null, subject: { k: 'value', value: 'News' }, text: { k: 'value', value: 'x' } }];
    const { id: automation } = await s.must('ada', 'POST', `${s.inBase}/automations`, { name: 'Letters', draft: { trigger: { type: 'recordCreated', tableId: s.tasks }, steps } });
    await s.must('ada', 'POST', `${s.inBase}/automations/${automation}/publish`, { andSwitchOn: true });
    const copy = await s.restore(await s.take('With an email'));
    expect(s.db.prepare('SELECT name, state, live_version FROM automations WHERE base_id = ?').all(copy)).toEqual([{ name: 'Letters', state: 'off', live_version: null }]);
    expect((await s.must('ada', 'GET', `/bases/${copy}/arrival`)).left).toContainEqual(expect.objectContaining({ where: 'Letters', why: expect.stringContaining('may send emails') }));
    await s.must('ada', 'DELETE', `${s.inBase}/automations/${automation}`);
    await s.must('ada', 'DELETE', '/mail-server');
  });
  it('is sealed: nothing of the base can be read in the file', async () => {
    const snapshot = await s.take('Sealed');
    const content = readFileSync(join(s.folder, 'snapshots', snapshot));
    for (const word of ['Tasks', 'House', 'Changed', 'parcel']) expect(content.includes(word)).toBe(false);
  });
  it('can be deleted, with its file', async () => {
    const snapshot = await s.take('For a moment');
    expect((await s.send('ada', 'DELETE', `${s.all}/${snapshot}`)).status).toBe(200);
    expect((await list()).some((one) => one.id === snapshot)).toBe(false);
    expect(readdirSync(join(s.folder, 'snapshots'))).not.toContain(snapshot);
    await refused(s.send('ada', 'POST', `${s.all}/${snapshot}/restore`, {}), 'notFound');
  });
  it('says that it is broken, and leaves nothing of a new base', async () => {
    const snapshot = await s.take('Damaged');
    const path = join(s.folder, 'snapshots', snapshot);
    const content = readFileSync(path);
    content[200]! ^= 1;
    writeFileSync(path, content);
    const before = s.db.prepare('SELECT count(*) AS n FROM bases').get();
    await expect(s.restore(snapshot)).rejects.toThrow('failed broken');
    expect(s.db.prepare('SELECT count(*) AS n FROM bases').get()).toEqual(before);
    await s.send('ada', 'DELETE', `${s.all}/${snapshot}`);
  });
  it('cannot be reached through another base', async () => {
    const snapshot = await s.take('Of this one');
    const other = (await s.must('ada', 'POST', `/workspaces/${s.workspaceId}/bases`, { name: 'Other', timeZone: 'UTC' })).id;
    await refused(s.send('ada', 'POST', `/bases/${other}/snapshots/${snapshot}/restore`, {}), 'notFound');
    await refused(s.send('ada', 'DELETE', `/bases/${other}/snapshots/${snapshot}`), 'notFound');
  });
});

describe('files', () => {
  it('stay as long as a snapshot names them, and go afterwards', async () => {
    const field = await s.field(s.tasks, 'Plans', 'attachment');
    const id = await s.add(s.tasks, { [s.name]: 'With a plan' });
    const form = new FormData();
    form.append('file', new Blob(['%PDF-1.4 the plan'], { type: 'application/pdf' }), 'Plan.pdf');
    const file = (await s.must('ada', 'POST', `${s.records(s.tasks)}/${id}/fields/${field}/attachments`, form)).id;
    await s.change(id, { [field]: [file] });
    const stored = String(s.db.prepare('SELECT storage_name FROM attachments WHERE id = ?').get(file)?.['storage_name']);
    const snapshot = await s.take('With files');
    expect((await list()).find((one) => one.id === snapshot)?.files).toBe(1);
    await s.change(id, { [field]: [] });
    await round();
    await s.later(40 * DAY);
    await round();
    expect(s.db.prepare('SELECT 1 FROM attachments WHERE id = ?').get(file)).toBeUndefined();
    expect(filesIn(join(s.folder, 'attachments'))).toContain(stored);
    // It still takes room, so it counts, however many snapshots name it.
    s.db.exec("INSERT INTO snapshot_files SELECT s.id, f.storage_name, f.size FROM snapshots s, snapshot_files f WHERE s.id <> f.snapshot_id");
    const snapshots = Number(s.db.prepare('SELECT sum(size) AS bytes FROM snapshots').get()?.['bytes']);
    expect(storedBytes(s.db)).toBe(snapshots + '%PDF-1.4 the plan'.length);
    s.db.prepare('DELETE FROM snapshot_files WHERE snapshot_id <> ?').run(snapshot);

    const copy = await s.restore(snapshot);
    const [mine] = s.db.prepare('SELECT a.storage_name, a.filename FROM attachments a JOIN fields f ON f.id = a.field_id JOIN tables t ON t.id = f.table_id WHERE t.base_id = ?').all(copy);
    expect(mine).toMatchObject({ filename: 'Plan.pdf' });
    expect(mine?.['storage_name']).not.toBe(stored);
    expect(filesIn(join(s.folder, 'attachments'))).toContain(mine?.['storage_name']);

    await s.running.parts.moving.dropSnapshot(snapshot);
    // By the clock of the disk, which the test can't move.
    s.clock.ms = Math.max(s.clock.ms, Date.now() + 2 * DAY);
    await round();
    expect(filesIn(join(s.folder, 'attachments'))).toEqual([mine?.['storage_name']]);
  });
});
