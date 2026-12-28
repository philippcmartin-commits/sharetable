import { join } from 'node:path';
import type { ArrivalReport, Id } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { refused } from '../automationApi/office.ts';
import { fullBase } from './full.ts';
import type { Full } from './full.ts';
import { idsIn, packed, withoutIds } from './parcels.ts';

let s: Full;
let [there, here]: [string, string] = ['', ''];
let made: Id<'base'>;
let report: ArrivalReport;
beforeAll(async () => {
  s = await fullBase();
  s.running.parts.store.db.prepare("UPDATE interfaces SET icon = 'people', color = 'green'").run();
  const { moving, store } = s.running.parts;
  const attachments = join(s.folder, 'attachments');
  there = (await packed(store.db, s.base as Id<'base'>, attachments)).folder;
  const { id, done } = moving.unpack({ from: there, workspaceId: s.workspaceId as Id<'workspace'>, userId: s.ada, name: null, people: { match: 'same' }, need: () => undefined });
  expect(await done).toBeNull();
  made = moving.read(s.ada, id).baseId!;
  report = moving.report(made);
  here = (await packed(store.db, made, attachments)).folder;
}, 60_000);

describe('a base with something of every kind', () => {
  it('is the same after it was packed, unpacked and packed again', () => {
    const [before, after] = [withoutIds(there), withoutIds(here)];
    expect(before.parcel.interfaces[0]?.pages).toHaveLength(9);
    expect(before.parcel.interfaces[0]?.picture).toEqual({ icon: 'people', color: 'green' });
    expect(before.parcel.automations.length).toBeGreaterThan(10);
    expect(after.text).toBe(before.text);
  });
  it('has not one old ID', () => {
    const { db } = s;
    const old = idsIn(withoutIds(there).raw);
    // People are the same ones, a checksum is that of the content, and one word only looks like an ID.
    const same = new Set([...db.prepare('SELECT id FROM users').all().map((row) => String(row['id'])), ...db.prepare('SELECT sha256 FROM attachments').all().map((row) => String(row['sha256'])), 'selectRecordsFast']);
    expect(old.size).toBeGreaterThan(100);
    expect([...idsIn(withoutIds(here).raw)].filter((id) => old.has(id) && !same.has(id))).toEqual([]);
  });
  it('says in the report that nothing is missing', () => {
    expect(report.left.map(({ where, what, why }) => ({ where, what, why }))).toEqual([
      { where: 'Things', what: 'view', why: 'Personal views stay with the person' }, { where: 'email', what: 'automation', why: expect.stringContaining('No mail server is entered') },
      { where: 'unfinished', what: 'automation', why: expect.stringContaining('It has to be finished') },
    ]);
    for (const { what, there: before, here: after } of report.counts) expect(after, what).toBe(before);
    expect(report.secrets).toEqual(['mailKey']);
    expect(report.compared.length).toBeGreaterThan(5);
    for (const field of report.compared) expect(field, field.where).toMatchObject({ different: 0, rounded: 0, otherForm: 0 });
  });
  it('has its automations switched off, and starts none', () => {
    const { db } = s;
    expect(db.prepare("SELECT count(*) AS n FROM automations WHERE base_id = ? AND state <> 'off'").get(made)).toEqual({ n: 0 });
    expect(db.prepare('SELECT count(*) AS n FROM runs').get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT count(*) AS n FROM events WHERE base_id = ?').get(made)).toEqual({ n: 0 });
    expect(db.prepare('SELECT count(*) AS n FROM secrets WHERE base_id = ?').get(made)).toEqual({ n: 0 });
  });
  it('gives its scripts no secret that somebody makes here under the same name, until somebody who may use it has allowed it', async () => {
    const secrets = `/bases/${made}/secrets`;
    const { id } = await s.must('ada', 'POST', secrets, { name: 'mailKey', value: 'made in here', sharing: { with: 'everybody' } });
    const [use] = (await s.must('ada', 'GET', secrets)).secrets[0].usedBy;
    expect(use).toMatchObject({ allowed: 'none', allowedBy: null });
    await refused(s.send('ada', 'POST', `/bases/${made}/automations/${use.id}/publish`, {}), 'invalidValue', /may not use the secret “mailKey” yet/);
    await s.must('ada', 'POST', `${secrets}/${id}/allow`, { automations: [{ id: use.id, revision: use.revision }] });
    expect((await s.must('ada', 'GET', secrets)).secrets[0].usedBy).toMatchObject([{ allowed: 'all' }]);
    await s.must('ada', 'DELETE', `${secrets}/${id}`);
  });
  it('can be used at once', async () => {
    const { tables } = await s.must('ada', 'GET', `/bases/${made}`);
    const things = tables.find((table: { name: string }) => table.name === 'Things');
    const { records } = await s.must('ada', 'POST', `/bases/${made}/tables/${things.id}/records/query`, {});
    expect(records).toHaveLength(2);
    const added = await s.must('ada', 'POST', `/bases/${made}/tables/${things.id}/records`, { records: [{ fields: {} }] });
    expect(added.records[0].number).toBe(4);
    // The default values of the fields came along too.
    const cells = Object.fromEntries(things.fields.map(({ id, name }: { id: string; name: string }) => [name.replace('Field ', ''), added.records[0].fields[id]]));
    expect(cells).toMatchObject({ longText: 'Draft', number: 1.5, checkbox: true, singleSelect: { name: 'Green' }, multiSelect: [{ name: 'Small' }, { name: 'Large' }], dateTime: '2026-01-31T10:00:00.000Z', singleUser: { id: s.ada } });
    expect(cells['date']).toMatch(/^2026-12-1/);
    expect(cells['multiUser']).toHaveLength(2);
  });
});
