import { statSync } from 'node:fs';
import { join } from 'node:path';
import { newId } from '@sharetable/shared';
import type { Id, Step } from '@sharetable/shared';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Progress } from '../../../src/data/moving/progress.ts';
import { updateRecords } from '../../../src/data/records/write.ts';
import { savedAlone } from '../../../src/db/together.ts';
import { FileFolder } from '../../../src/data/files/folder.ts';
import { fullBase } from '../full.ts';
import type { Full } from '../full.ts';
import { filesIn } from '../parcels.ts';
import { copying, renewed } from './copying.ts';

let s: Full;
let c: ReturnType<typeof copying>;
let copy: Id<'table'>;
/** From the old IDs to the new ones: of the table, its fields by name, options by place, records by number, views by name and files by record. */
let ids: Map<string, string>;
let [quiet, afterwards]: unknown[] = [];
const told = () => ['runs', 'events', 'notifications', 'mails', 'comments', 'follows', 'form_links', 'automations'].map((table) => [table, c.rows(`SELECT count(*) AS n FROM ${table}`)[0]?.['n']]);
beforeAll(async () => {
  s = await fullBase();
  c = copying(s);
  await s.must('ada', 'POST', `${s.inRecords(s.things)}/${s.records.first}/comments`, { text: 'A word' });
  // They would run if a change in Tasks were told: its records get a new link.
  const seen: Step = { id: newId('step'), type: 'createRecord', tableId: s.log, fields: { [s.entry]: { k: 'value', value: 'Seen' } } } as unknown as Step;
  await s.automation({ type: 'recordCreated', tableId: s.tasks }, [seen], 'New');
  await s.automation({ type: 'recordUpdated', tableId: s.tasks, viewId: null, fieldIds: 'all' }, [seen], 'Changed');
  await s.settled();
  quiet = told();
  copy = await c.table(s.things);
  await s.settled();
  afterwards = told();
  const pairs: [string, string][] = [[s.things, copy]];
  const [old, now] = [c.fields(s.things), c.fields(copy)];
  for (const [name, field] of Object.entries(old)) {
    pairs.push([field['id'], now[name]?.['id']]);
    for (const [at, option] of (field['options'].options ?? []).entries()) pairs.push([option.id, now[name]?.['options'].options[at].id]);
  }
  const copies = c.records(copy);
  for (const [at, record] of c.records(s.things).entries()) pairs.push([record['id'], copies[at]?.['id']]);
  const views = c.rows('SELECT id, name FROM views WHERE table_id = ?', copy);
  for (const view of c.rows('SELECT id, name FROM views WHERE table_id = ?', s.things)) pairs.push([view['id'], views.find(({ name }) => name === view['name'])?.['id']]);
  const [file] = c.rows('SELECT a.id FROM attachments a JOIN records r ON r.id = a.record_id WHERE r.table_id = ?', copy);
  pairs.push([s.file, file?.['id']]);
  ids = new Map(pairs);
}, 30_000);
afterEach(() => { vi.restoreAllMocks(); });

describe('the copy of a table', () => {
  it('stands after the original and is called after it', async () => {
    const { tables } = await s.must('ada', 'GET', s.inBase);
    const names = tables.map(({ name }: { name: string }) => name);
    expect(names.slice(names.indexOf('Things'))).toEqual(['Things', 'Things copy']);
    expect(c.rows('SELECT description FROM tables WHERE id = ?', copy)).toEqual([{ description: 'All of them' }]);
    expect(new Set(ids.values()).size).toBe(ids.size);
    for (const [old, now] of ids) expect(now, old).toMatch(new RegExp(`^${old.slice(0, 3)}`));
  });
  it('has every field with all its settings, which point into the copy where they pointed into the original', () => {
    // When it was made, and from where on its history counts.
    const ownWay = { created_at: '', defined_after: 0 };
    const [old, now] = [c.fields(s.things), c.fields(copy)];
    expect(Object.keys(now)).toEqual(Object.keys(old));
    for (const [name, field] of Object.entries(old)) {
      const wanted = renewed(field, ids);
      if (name === 'Field button') wanted['options'].automationId = null;
      // The other table has a field of its own for the way back.
      if (name === 'Field link') wanted['options'].reverseFieldId = now[name]?.['options'].reverseFieldId;
      expect({ ...now[name], ...ownWay }, name).toEqual({ ...wanted, ...ownWay });
    }
    expect(old['Field button']?.['options'].automationId).not.toBeNull();
  });
  it('has every record with its number, times, people, values and results', () => {
    const [old, now] = [c.records(s.things), c.records(copy)];
    expect(old).toHaveLength(2);
    // Nobody has changed the copies yet.
    for (const record of old) record['revision'] = now[0]?.['revision'];
    expect(now).toEqual(renewed(old, ids));
    expect(Object.keys(now[0]?.['cells'])).toHaveLength(Object.keys(old[0]?.['cells']).length);
    expect(c.rows('SELECT next_number FROM tables WHERE id = ?', copy)).toEqual(c.rows('SELECT next_number FROM tables WHERE id = ?', s.things));
  });
  it('links to the same records of other tables, which show it in a new field, and to its own records', async () => {
    const [old, now] = [await c.seen(s.things), await c.seen(copy)];
    for (const key of ['link', 'single', 'self']) for (const [id, fields] of Object.entries(old)) {
      expect(now[ids.get(id)!]?.[ids.get(s.f[key]!)!], `${key} of ${id}`).toEqual(renewed(fields[s.f[key]!], ids));
    }
    const tasks = c.fields(s.tasks);
    const [mine, theirs] = [tasks['Things copy'], Object.values(tasks).find(({ options }) => options.reverseFieldId === s.f['link'])];
    expect(mine?.['options']).toEqual({ ...theirs?.['options'], tableId: copy, reverseFieldId: ids.get(s.f['link']!), side: 'to' });
    const there = await c.seen(s.tasks);
    expect(there[s.records.house]?.[mine?.['id']]).toEqual(renewed(there[s.records.house]?.[theirs?.['id']], ids));
    expect(there[s.records.house]?.[mine?.['id']]).toHaveLength(2);
  });
  it('starts no automation, tells nobody, and brings no comment, link to a form or history', () => { expect(afterwards).toEqual(quiet); });
  it('has the shared views and those of the person, with new IDs inside', () => {
    const views = (table: string) => c.rows('SELECT id, name, type, config, owner_id, locked, position FROM views WHERE table_id = ? ORDER BY position, name', table).map((row) => ({ ...row, config: JSON.parse(row['config']) }));
    expect(views(copy)).toEqual(renewed(views(s.things), ids));
    expect(views(copy).some(({ config }) => JSON.stringify(config).includes(s.things))).toBe(false);
  });
  it('shows the same after everything is worked out again and read anew', async () => {
    const before = [c.records(copy).map(({ computed }) => computed), await c.seen(copy), await c.seen(s.tasks)];
    s.running.parts.store.structure(s.base as Id<'base'>, () => ({ value: null, everything: true }));
    const look = async () => [c.records(copy).map(({ computed }) => computed), await c.seen(copy), await c.seen(s.tasks)];
    expect(await look()).toEqual(before);
    s.running.parts.store.memory.schemaChanged(s.base as Id<'base'>, { tables: [s.tasks, copy], blank: new Set() });
    expect(await look()).toEqual(before);
    expect(c.rows('SELECT count(*) AS n FROM tables WHERE unsettled = 1')).toEqual([{ n: 0 }]);
    expect(c.rows('SELECT count(*) AS n FROM bases WHERE arriving = 1')).toEqual([{ n: 0 }]);
  });
  it('without records is empty and begins to count anew', async () => {
    const empty = await c.table(s.things, { name: 'Empty', withRecords: false });
    expect([c.records(empty), Object.keys(c.fields(empty))]).toEqual([[], Object.keys(c.fields(s.things))]);
    expect(c.rows('SELECT next_number FROM tables WHERE id = ?', empty)).toEqual([{ next_number: 1 }]);
    expect((await s.send('ada', 'POST', `${s.inBase}/tables/${s.things}/duplicate`, { name: 'empty' })).code).toBe('conflict');
  });
});

describe('files of a copy', () => {
  const read = async (table: string, record: string, field: string, file: string): Promise<number> =>
    (await fetch(`${s.running.url}/api/v1${s.inBase}/tables/${table}/records/${record}/fields/${field}/attachments/${file}`, { headers: { cookie: s.cookieOf('ada') } })).status;
  it.each([['a second name on the disk', false], ['a real copy where the disk has no second names', true]])('are %s, and one goes without the other', async (_, isPlain) => {
    if (isPlain) {
      const { again } = FileFolder.prototype;
      const plain = new FileFolder(join(s.folder, 'attachments'), () => Promise.reject(Object.assign(new Error('no links'), { code: 'EPERM' })));
      vi.spyOn(FileFolder.prototype, 'again').mockImplementation((from, to) => again.call(plain, from, to));
    }
    const count = filesIn(join(s.folder, 'attachments')).length;
    const other = await c.table(s.things, { name: `Files ${isPlain}` });
    expect(filesIn(join(s.folder, 'attachments'))).toHaveLength(count + 1);
    const names = c.rows('SELECT storage_name FROM attachments').map((one) => join(s.folder, 'attachments', String(one['storage_name']).slice(0, 2), String(one['storage_name'])));
    expect(new Set(names.map((path) => statSync(path, { bigint: true }).ino)).size).toBe(isPlain ? 2 : 1);
    const [row] = c.rows('SELECT a.id, a.record_id, a.field_id, a.filename, a.sha256 FROM attachments a JOIN records r ON r.id = a.record_id WHERE r.table_id = ?', other);
    expect([row?.['filename'], row?.['sha256']]).toEqual(Object.values(c.rows('SELECT filename, sha256 FROM attachments WHERE id = ?', s.file)[0]!));
    expect(await read(other, row?.['record_id'], row?.['field_id'], row?.['id'])).toBe(200);
    await s.must('ada', 'DELETE', `${s.inBase}/tables/${other}`);
    expect(await read(s.things, s.records.first, s.f['attachment']!, s.file)).toBe(200);
  });
});

describe('while others go on working', () => {
  /** Calls `then` when the copy has reached this phase. */
  const at = (phase: string, then: () => void): void => {
    const { begin } = Progress.prototype;
    vi.spyOn(Progress.prototype, 'begin').mockImplementation(function (this: Progress, next, total) { begin.call(this, next, total); if (next === phase) then(); });
  };
  it('is as the original was at one moment, and right about what other tables say today', async () => {
    const { store } = s.running.parts;
    at('links', () => {
      s.saveNow(s.records.house, { [s.hours]: 100 });
      savedAlone(() => updateRecords(store, s.gate(), { tableId: s.things, records: [{ id: s.records.first, fields: { [s.thing]: 'Too late', [s.f['self']!]: [] } }] }));
    });
    const made = await c.table(s.things, { name: 'One moment' });
    await s.running.parts.moving.settled();
    const [fields, records] = [c.fields(made), c.records(made)];
    expect(records[0]?.['cells'][fields['Name']?.['id']]).toBe('First');
    expect((await c.seen(made))[records[0]?.['id']]?.[fields['Field self']?.['id']]).toMatchObject([{ id: records[0]?.['id'] }]);
    expect(records.map(({ computed }) => computed[fields['Field rollup']?.['id']])).toEqual([101, 100]);
    expect(records[0]?.['computed'][fields['Field formula']?.['id']]).toBe(103.5);
  });
});
