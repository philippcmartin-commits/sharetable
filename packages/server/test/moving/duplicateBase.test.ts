import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Id, MoveState } from '@sharetable/shared';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { refused } from '../automationApi/office.ts';
import { fullBase } from './full.ts';
import type { Full } from './full.ts';
import { packed, withoutIds } from './parcels.ts';
import { snapshotOffice } from './snapshotOffice.ts';
import type { SnapshotOffice } from './snapshotOffice.ts';

type Site = Pick<Full, 'must' | 'running' | 'inBase'>;
/** Starts one and waits until it is over. */
async function duplicate(s: Site, body: object = {}, who = 'ada'): Promise<MoveState> {
  const { id } = await s.must(who, 'POST', `${s.inBase}/duplicate`, body);
  await s.running.parts.moving.settled();
  return s.must(who, 'GET', `/moves/${id}`);
}
const sealedFiles = ({ folder }: { folder: string }): string[] => { try { return readdirSync(join(folder, 'snapshots')); } catch { return []; } };

describe('a duplicate of a base with something of every kind', () => {
  let s: Full;
  beforeAll(async () => { s = await fullBase(); }, 60_000);
  const count = (table: string, baseId: string): number => Number(s.db.prepare(`SELECT count(*) AS n FROM ${table} WHERE base_id = ?`).get(baseId)?.['n']);
  const parcelOf = async (baseId: string) => withoutIds((await packed(s.running.parts.store.db, baseId as Id<'base'>, join(s.folder, 'attachments'))).folder);

  it('is the same with its records, and the original stays as it was', async () => {
    const before = await parcelOf(s.base);
    const move = await duplicate(s, { name: before.parcel.base.name });
    expect(move).toMatchObject({ kind: 'restore', status: 'ready', problem: null });
    expect((await parcelOf(move.baseId!)).text).toBe(before.text);
    expect((await parcelOf(s.base)).raw).toBe(before.raw);
    expect(s.db.prepare("SELECT count(*) AS n FROM automations WHERE base_id = ? AND state <> 'off'").get(move.baseId)).toEqual({ n: 0 });
    expect([count('secrets', s.base), count('secrets', move.baseId!)]).toEqual([1, 0]);
  }, 30_000);
  it('has everything but the records without them, and counts from 1 again', async () => {
    const [old, move] = [await parcelOf(s.base), await duplicate(s, { withRecords: false })];
    const { parcel } = await parcelOf(move.baseId!);
    expect(parcel.tables.map(({ name, fields, views }) => [name, fields.length, views.length])).toEqual(old.parcel.tables.map(({ name, fields, views }) => [name, fields.length, views.length]));
    expect([parcel.automations.length, parcel.interfaces.length]).toEqual([old.parcel.automations.length, old.parcel.interfaces.length]);
    expect(old.parcel.tables.some(({ records, nextNumber }) => records > 0 && (nextNumber ?? 0) > 1)).toBe(true);
    for (const { records, nextNumber } of parcel.tables) expect([records, nextNumber]).toEqual([0, 1]);
  }, 30_000);
  it('is called after the original, and leaves no snapshot and no file in between', async () => {
    const move = await duplicate(s, { withRecords: false });
    expect(move.name).toBe('Work copy');
    expect(await s.must('ada', 'GET', `/bases/${move.baseId}`)).toMatchObject({ name: 'Work copy', whole: true });
    expect([count('snapshots', s.base), count('snapshots', move.baseId!), sealedFiles(s)]).toEqual([0, 0, []]);
  }, 30_000);
});

describe('who may duplicate a base', () => {
  let s: SnapshotOffice;
  beforeEach(async () => { s = await snapshotOffice(); }, 30_000);
  const bases = () => s.db.prepare('SELECT count(*) AS n FROM bases').get();
  const start = (who: string) => s.send(who, 'POST', `${s.inBase}/duplicate`, {});

  it('only somebody from whom nothing is hidden and who may make a base in the workspace', async () => {
    const before = bases();
    await s.person('bob', 'owner');
    await refused(start('bob'), 'notAllowed');
    await s.inWorkspace('bob', 'creator');
    await s.signIn('bob');
    await s.role('bob', 'table', s.log, 'none');
    await refused(start('bob'), 'notAllowed');
    await s.person('eve', 'creator');
    await refused(start('eve'), 'notAllowed');
    expect(bases()).toEqual(before);
    expect(s.db.prepare('SELECT count(*) AS n FROM moves').get()).toEqual({ n: 0 });
  });
  it('gives nobody more in it than they have in the original', async () => {
    await s.person('eve', null);
    await s.inWorkspace('eve', 'editor');
    await s.role('eve', 'table', s.log, 'none');
    await s.signIn('eve');
    await s.fieldRule('eve', s.notes, 'hidden');
    const { baseId } = await duplicate(s);
    const tables = (await s.must('eve', 'GET', `/bases/${baseId}`)).tables as { name: string; fields: { name: string }[] }[];
    const old = (await s.must('eve', 'GET', s.inBase)).tables as typeof tables;
    expect(tables.map(({ name, fields }) => [name, fields.map((field) => field.name)])).toEqual(old.map(({ name, fields }) => [name, fields.map((field) => field.name)]));
    expect(JSON.stringify(tables)).not.toMatch(/Log|Notes/);
  });
  it('is asked again at the end, and nothing is left if the right is gone by then', async () => {
    await s.person('bob', null);
    await s.inWorkspace('bob', 'owner');
    await s.signIn('bob');
    const before = bases();
    const { moving } = s.running.parts;
    let asked = 0;
    const bob = s.people.get('bob') as Id<'user'>;
    const need = (): void => { asked += 1; if (asked > 1) throw new Error('No longer'); };
    const { id, done } = moving.duplicate({ baseId: s.base as Id<'base'>, userId: bob, name: 'Copy', withRecords: true, need });
    expect(await done).not.toBeNull();
    await moving.settled();
    expect([moving.read(bob, id).status, asked, bases(), sealedFiles(s)]).toEqual(['failed', 2, before, []]);
  });
  it('can be stopped, and nothing is left', async () => {
    const before = bases();
    const { id } = await s.must('ada', 'POST', `${s.inBase}/duplicate`, {});
    await s.must('ada', 'POST', `/moves/${id}/stop`);
    await s.settled();
    expect([(await s.must('ada', 'GET', `/moves/${id}`)).status, bases(), sealedFiles(s)]).toEqual(['stopped', before, []]);
  });
});
