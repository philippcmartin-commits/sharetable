import { BASE_LIMITS, newId } from '@toastable/shared';
import { expect, it } from 'vitest';
import { hourly } from '../../src/app/jobs.ts';
import { wizard } from './files/importing.ts';
import { snapshotOffice } from './snapshotOffice.ts';
import { craft } from './zip/craft.ts';

const DAY = 86_400_000;
/** Ten seconds on a usual computer. On the busy ones of GitHub with Windows it took 1 to more than 5 minutes. */
const LONGEST_MS = 600_000;

it('a table in the trash gets its last snapshot, also when the base would have too many fields with it', async () => {
  const s = await snapshotOffice();
  // Straight into the table, as many requests would do it.
  const make = async (name: string, many: number): Promise<string> => {
    const made = await s.must('ada', 'POST', `${s.inBase}/tables`, { name, fields: [{ name: 'A', type: 'text', options: {} }, { name: 'F', type: 'formula', options: { formula: '1 + 1' } }] });
    const copy = s.db.prepare("INSERT INTO fields (id, table_id, name, description, type, options, position, created_at) SELECT ?, table_id, ?, '', type, options, ?, created_at FROM fields WHERE id = ?");
    s.db.exec('BEGIN');
    for (let nr = 1; nr < many; nr += 1) copy.run(newId('field'), `F${nr}`, nr + 2, made.fieldIds[1]);
    s.db.exec('COMMIT');
    await s.must('ada', 'POST', `${s.inBase}/tables/${made.id}/fields`, { name: 'Z', type: 'text', options: {} });
    return made.id;
  };
  const each = BASE_LIMITS.computed / 5 - 50;
  for (let nr = 0; nr < 4; nr += 1) await make(`T${nr}`, each);
  const old = await make('Old', each);
  await s.must('ada', 'DELETE', `${s.inBase}/tables/${old}`);
  await make('New', each);
  await s.later(31 * DAY);
  await hourly(s.running.parts, (_, error) => { throw error; });
  expect(s.db.prepare("SELECT count(*) AS n FROM snapshots WHERE reason = 'purge'").get()?.['n']).toBe(1);
  expect(s.db.prepare('SELECT 1 FROM tables WHERE id = ?').get(old)).toBeUndefined();
  const { id } = s.db.prepare("SELECT id FROM snapshots WHERE reason = 'purge'").get()!;
  await s.signIn('ada');
  expect(await s.tableIn(await s.restore(String(id)), 'Old')).toBeDefined();
}, 300_000);

it('a base that came in with as many fields as allowed can be used, and a snapshot of it restored', async () => {
  const s = await snapshotOffice();
  const w = wizard({ send: (method, path, body) => s.send('ada', method, path, body) }, s.workspaceId);
  // None of them can name a record, so each table gets one field more.
  const tables = Array.from({ length: 1000 }, (_, at) => {
    const fields = Array.from({ length: BASE_LIMITS.fields / 1000 }, (_field, nr) => ({ id: newId('field'), name: `N${nr}`, type: 'checkbox', options: {} }));
    return { id: newId('table'), name: `T${at}`, primaryFieldId: fields[0]?.id, fields, views: [], records: 0 };
  });
  const parcel = { format: 'toastable-parcel', version: 1, from: { program: 'x', id: null, readAt: '2026-12-01T10:00:00.000Z' }, base: { name: 'B', timeZone: 'UTC' }, people: [], tables, automations: [], interfaces: [], left: [] };
  const { path } = await w.begin({ 'x.zip': craft([{ name: 'parcel.json', text: JSON.stringify(parcel) }]) });
  const { baseId } = await w.start(path);
  const base = await w.must('GET', `/bases/${baseId}`);
  const begin = performance.now();
  expect((await s.send('ada', 'POST', `/bases/${baseId}/tables/${base.tables[0].id}/fields`, { name: 'One more', type: 'text', options: {} })).status).toBe(409);
  // It was almost six seconds when every table looked through all fields.
  expect(performance.now() - begin).toBeLessThan(2000);
  const taken = await s.finished('ada', await s.must('ada', 'POST', `/bases/${baseId}/snapshots`, { name: 'S' }));
  expect(taken.status).toBe('ready');
  expect((await s.finished('ada', await s.must('ada', 'POST', `/bases/${baseId}/snapshots/${taken.snapshotId}/restore`, {}))).status).toBe('ready');
}, LONGEST_MS);
