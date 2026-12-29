import { hash } from 'node:crypto';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Id, Parcel } from '@toastable/shared';
import { contentOfSnapshot } from '../../src/data/backups/snapshot.ts';
import { removeUnusedFiles } from '../../src/data/attachments/cleanUp.ts';
import { packed, parcelFolder } from '../moving/parcels.ts';
import { snapshotOffice } from '../moving/snapshotOffice.ts';
import type { SnapshotOffice } from '../moving/snapshotOffice.ts';
import { png, sentPicture } from './picture.ts';

const SCRIPT = '<svg onload="alert(1)"/>';
const DAY = 86_400_000;
let s: SnapshotOffice;
const colours = { base: [1, 1, 1], portal: [2, 2, 2], view: [3, 3, 3], page: [4, 4, 4] };
beforeAll(async () => {
  s = await snapshotOffice();
  const bring = async (place: string, colour: number[]): Promise<Id<'picture'>> => (await s.must('ada', 'POST', `${s.inBase}/pictures?place=${place}`, sentPicture(png(2, 2, colour)))).id;
  const form = { type: 'form', title: 'T', intro: '', thanks: '', fields: [{ fieldId: s.name, required: false, showIf: null, linkChoices: null }] };
  await s.must('ada', 'PATCH', s.inBase, { look: { accent: '#0a7d4b', icon: 'chart', logo: await bring(s.base, colours.base) } });
  await s.must('ada', 'PATCH', s.inPortal, { look: { banner: await bring(s.portal, colours.portal), corners: 'square' }, navigation: 'top' });
  await s.must('ada', 'POST', `${s.inBase}/tables/${s.tasks}/views`, { name: 'Form', config: { ...form, look: { logo: await bring(s.tasks, colours.view) } } });
  await s.page({ ...form, tableId: s.tasks, look: { logo: await bring(s.portal, colours.page), width: 'wide' } }, 'Form page');
  // Nobody uses this one.
  await bring(s.base, [5, 5, 5]);
}, 60_000);

/** The looks in a base, with the content of each picture in place of its ID. */
async function looksIn(baseId: string): Promise<unknown[]> {
  const content = async (look: Record<string, unknown> | undefined): Promise<unknown> => look && Object.fromEntries(await Promise.all(Object.entries(look).map(async ([key, value]) => {
    if (key !== 'logo' && key !== 'banner') return [key, value];
    const row = s.db.prepare('SELECT storage_name FROM pictures WHERE id = ? AND base_id = ?').get(String(value), baseId);
    const name = String(row?.['storage_name']);
    return [key, readFileSync(join(s.folder, 'attachments', name.slice(0, 2), name)).toString('base64')];
  })));
  const all = (sql: string) => s.db.prepare(sql).all(baseId).map((row) => JSON.parse(String(row['look'])) as Record<string, unknown>);
  const [base] = all('SELECT look FROM bases WHERE id = ?');
  const [portal] = all('SELECT look FROM interfaces WHERE base_id = ?');
  const [view] = all("SELECT json_extract(v.config, '$.look') AS look FROM views v JOIN tables t ON t.id = v.table_id WHERE t.base_id = ? AND v.type = 'form'");
  const [draft] = all("SELECT json_extract(p.draft, '$.look') AS look FROM pages p JOIN interfaces i ON i.id = p.interface_id WHERE i.base_id = ?");
  const [published] = all("SELECT json_extract(p.published, '$.look') AS look FROM pages p JOIN interfaces i ON i.id = p.interface_id WHERE i.base_id = ?");
  return Promise.all([base, portal, view, draft, published].map(content));
}
const b64 = (colour: number[]): string => png(2, 2, colour).toString('base64');
const EXPECTED = [
  { accent: '#0a7d4b', icon: 'chart', logo: b64(colours.base) }, { banner: b64(colours.portal), corners: 'square' }, { logo: b64(colours.view) },
  { logo: b64(colours.page), width: 'wide' }, { logo: b64(colours.page), width: 'wide' },
];
const navigation = (baseId: string) => s.db.prepare('SELECT navigation FROM interfaces WHERE base_id = ?').get(baseId)?.['navigation'];

describe('looks go along', () => {
  it('into a copy of the base, with files of their own', async () => {
    const { id } = await s.must('ada', 'POST', `${s.inBase}/duplicate`, {});
    await s.settled();
    const { baseId } = await s.must('ada', 'GET', `/moves/${id}`);
    expect(await looksIn(baseId)).toEqual(EXPECTED);
    expect([navigation(baseId), s.db.prepare('SELECT count(*) AS n FROM pictures WHERE base_id = ?').get(baseId)?.['n']]).toEqual(['top', 4]);
    expect(s.db.prepare('SELECT count(*) AS n, count(DISTINCT storage_name) AS files FROM pictures').get()).toEqual({ n: 9, files: 9 });
  });
  it('into a snapshot, which keeps the files after the look was changed', async () => {
    const snapshot = await s.take();
    await s.must('ada', 'PATCH', s.inBase, { look: null });
    await s.later(40 * DAY);
    await removeUnusedFiles({ db: s.db, files: s.running.parts.files, nowMs: s.clock.ms, keepDays: 30 });
    await s.later(40 * DAY);
    await removeUnusedFiles({ db: s.db, files: s.running.parts.files, nowMs: s.clock.ms, keepDays: 30 });
    expect(s.db.prepare('SELECT count(*) AS n FROM pictures WHERE base_id = ?').get(s.base)).toEqual({ n: 3 });
    expect(await looksIn(await s.restore(snapshot))).toEqual(EXPECTED);
    const logo = (await s.must('ada', 'POST', `${s.inBase}/pictures?place=${s.base}`, sentPicture(png(2, 2, colours.base)))).id;
    await s.must('ada', 'PATCH', s.inBase, { look: { logo } });
  });
  it('into a backup: the copy names every file', () => {
    const copy = join(parcelFolder(), 'copy.db');
    s.db.prepare('VACUUM INTO ?').run(copy);
    const { files } = contentOfSnapshot(copy);
    for (const { storage_name: name } of s.db.prepare('SELECT storage_name FROM pictures').all()) expect([...files.keys()]).toContain(name);
  });
  it('and only those that a look names are in a parcel', async () => {
    const { folder, parcel } = await packed(s.db, s.base as Id<'base'>, join(s.folder, 'attachments'));
    expect([parcel.pictures?.length, readdirSync(join(folder, 'files')).length]).toEqual([4, 4]);
  });
});

it('a parcel with a missing, forged or damaged picture arrives without it, and says so', async () => {
  const { folder } = await packed(s.db, s.base as Id<'base'>, join(s.folder, 'attachments'));
  const at = join(folder, 'parcel.json');
  const parcel = JSON.parse(readFileSync(at, 'utf8')) as Parcel;
  const [gone, script] = parcel.pictures!;
  rmSync(join(folder, 'files', gone!.file.path));
  writeFileSync(join(folder, 'files', script!.file.path), SCRIPT);
  Object.assign(script!.file, { size: SCRIPT.length, sha256: hash('sha256', SCRIPT) });
  writeFileSync(at, JSON.stringify(parcel));
  const userId = s.db.prepare("SELECT id FROM users WHERE name = 'Ada'").get()?.['id'] as Id<'user'>;
  const { id, done } = s.running.parts.moving.unpack({ from: folder, workspaceId: s.workspaceId as Id<'workspace'>, userId, name: 'Back', people: { match: 'names' }, need: () => undefined });
  await done;
  const { baseId, status } = await s.must('ada', 'GET', `/moves/${id}`);
  expect(status).toBe('ready');
  const report = JSON.parse(String(s.db.prepare('SELECT report FROM arrival_reports WHERE base_id = ?').get(baseId)?.['report']));
  expect(report.left.filter(({ what }: { what: string }) => what === 'file').map(({ why }: { why: string }) => why).sort()).toEqual(['It is no picture that can be shown here', 'The file is not in the parcel']);
  expect(s.db.prepare('SELECT count(*) AS n FROM pictures WHERE base_id = ?').get(baseId)).toEqual({ n: 2 });
  // The form itself is there, only without what didn't come along.
  expect(s.db.prepare("SELECT count(*) AS n FROM views v JOIN tables t ON t.id = v.table_id WHERE t.base_id = ? AND v.type = 'form'").get(baseId)).toEqual({ n: 1 });
});
