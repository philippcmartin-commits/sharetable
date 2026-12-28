import type { Id } from '@sharetable/shared';
import { READ_ONLY_TYPES } from '@sharetable/shared';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { updateRecords } from '../../../src/data/records/write.ts';
import { savedAlone } from '../../../src/db/together.ts';
import { Progress } from '../../../src/data/moving/progress.ts';
import { refused } from '../../automationApi/office.ts';
import { fullBase } from '../full.ts';
import type { Full } from '../full.ts';
import { copying, renewed } from './copying.ts';

let s: Full;
let c: ReturnType<typeof copying>;
let gone: Id<'record'>;
beforeAll(async () => {
  s = await fullBase();
  c = copying(s);
  gone = await s.add(s.things, { [s.thing]: 'Gone', [s.f['number']!]: 7, [s.f['link']!]: [s.records.house] });
  await s.must('ada', 'POST', `${s.inRecords(s.things)}/delete`, { ids: [gone] });
}, 30_000);
afterEach(() => { vi.restoreAllMocks(); });
const named = (id: string): [string, Record<string, any>] => Object.entries(c.fields(s.things)).find(([, field]) => field['id'] === id)!;
/** Calls `then` when the next copy asks whether it was stopped. */
const meanwhile = (then: () => void): void => {
  const { check } = Progress.prototype;
  vi.spyOn(Progress.prototype, 'check').mockImplementationOnce(function (this: Progress) { check.call(this); then(); });
};

describe('the copy of a field', () => {
  it('of every type that people fill in has the settings and all values', async () => {
    const kinds = Object.values(c.fields(s.things)).filter(({ type }) => !READ_ONLY_TYPES.has(type));
    expect(kinds.length).toBeGreaterThan(20);
    const changed = c.rows('SELECT revision, modified_at, modified_by FROM records ORDER BY id');
    const events = c.rows('SELECT count(*) AS n FROM events');
    for (const field of kinds) {
      const id = await c.field(s.things, field['id']);
      const [name, copy] = named(id);
      expect([name, copy['type'], copy['position'] > field['position']]).toEqual([`${field['name']} copy`, field['type'], true]);
      const options = new Map<string, string>((field['options'].options ?? []).map((option: { id: string }, at: number) => [option.id, copy['options'].options[at].id]));
      if (field['type'] !== 'link') expect(copy['options'], name).toEqual(renewed(field['options'], options));
      for (const [record, fields] of Object.entries(await c.seen(s.things))) {
        if (field['type'] !== 'attachment') { expect(fields[id], `${name} of ${record}`).toEqual(renewed(fields[field['id']], options)); continue; }
        const plain = (files: { filename: string; size: number; type: string }[] | null) => files?.map(({ filename, size, type }) => ({ filename, size, type }));
        expect(plain(fields[id]), name).toEqual(plain(fields[field['id']]));
      }
    }
    expect(c.rows('SELECT revision, modified_at, modified_by FROM records ORDER BY id')).toEqual(changed);
    expect(c.rows('SELECT count(*) AS n FROM events')).toEqual(events);
  });
  it('stands right after the original, and can go to the trash and come back', async () => {
    const id = await c.field(s.things, s.f['rating']!, { name: 'Stars' });
    const order = Object.values(c.fields(s.things)).map((field) => field['id']);
    expect(order.indexOf(id)).toBe(order.indexOf(s.f['rating']) + 1);
    const before = await c.seen(s.things);
    await s.remove(s.things, id);
    await s.must('ada', 'POST', `${s.inBase}/trash/restore`, { id });
    expect(await c.seen(s.things)).toEqual(before);
    expect(before[s.records.first]?.[id]).toBe(4);
  });
  it('of a link gets a way back of its own, and takes nobody\'s place', async () => {
    const only = await s.field(s.things, 'Only', 'link', { tableId: s.tasks, single: true });
    const { options } = c.fields(s.things)['Only']!;
    await s.must('ada', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${options.reverseFieldId}`, { field: { type: 'link', options: { tableId: s.things, single: true } } });
    await s.change(s.records.first, { [only]: [s.records.roof] }, 'ada', s.things);
    const copy = await c.field(s.things, only);
    const back = Object.values(c.fields(s.tasks)).find((field) => field['options'].reverseFieldId === copy);
    expect(back?.['options']).toEqual({ tableId: s.things, reverseFieldId: copy, side: 'to', single: true });
    expect((await c.seen(s.things))[s.records.first]).toMatchObject({ [only]: [{ id: s.records.roof }], [copy]: [{ id: s.records.roof }] });
    expect((await c.seen(s.tasks))[s.records.roof]).toMatchObject({ [options.reverseFieldId]: [{ id: s.records.first }], [String(back?.['id'])]: [{ id: s.records.first }] });
  });
  it('is right in memory and on the disk, also when it is read anew', async () => {
    const before = [await c.seen(s.things), await c.seen(s.tasks)];
    s.running.parts.store.memory.schemaChanged(s.base as Id<'base'>, { tables: [s.things, s.tasks], blank: new Set() });
    expect([await c.seen(s.things), await c.seen(s.tasks)]).toEqual(before);
  });
  it('has the value of a record in the trash once that comes back', async () => {
    const [plain, link] = [await c.field(s.things, s.f['number']!, { name: 'Back' }), await c.field(s.things, s.f['link']!, { name: 'Back too' })];
    await s.must('ada', 'POST', `${s.inBase}/trash/restore`, { ids: [gone] });
    const fields = (await c.seen(s.things))[gone];
    expect(fields).toMatchObject({ [s.f['number']!]: 7, [plain]: 7, [s.f['link']!]: [{ id: s.records.house }] });
    // The help says so.
    expect(fields?.[link]).toBeNull();
  });
  it('has the values of one moment, and leaves what others write meanwhile', async () => {
    const [number, text] = [s.f['number']!, s.thing];
    meanwhile(() => { savedAlone(() => updateRecords(s.running.parts.store, s.gate(), { tableId: s.things, records: [{ id: s.records.first, fields: { [number]: 50, [text]: 'New name' } }] })); });
    const id = await c.field(s.things, number, { name: 'Then' });
    const now = (await c.seen(s.things))[s.records.first];
    expect(now).toMatchObject({ [id]: 1.25, [number]: 50, [text]: 'New name' });
    s.running.parts.store.memory.schemaChanged(s.base as Id<'base'>, { tables: [s.things], blank: new Set() });
    expect((await c.seen(s.things))[s.records.first]).toEqual(now);
  });
});

describe('what is refused', () => {
  const at = (field: string): string => `${s.inBase}/tables/${s.things}/fields/${field}/duplicate`;
  it('fields that the program fills in, names that are taken and fields that are not there', async () => {
    for (const key of ['formula', 'lookup', 'rollup', 'count', 'autonumber', 'createdTime', 'modifiedBy', 'button']) await refused(s.send('ada', 'POST', at(s.f[key]!), {}), 'invalidValue', /filled in by the program/);
    await refused(s.send('ada', 'POST', at(s.f['number']!), { name: 'name' }), 'conflict');
    await refused(s.send('ada', 'POST', at('fldNONExxxxxxxxxx'), {}), 'notFound');
  });
  it('a second copy in the same table while one is under way', async () => {
    const [one, two] = await Promise.all([s.send('ada', 'POST', at(s.f['url']!), { name: 'One' }), s.send('ada', 'POST', at(s.f['url']!), { name: 'Two' })]);
    expect([one.status, two.code].sort()).toEqual([200, 'busy']);
  });
  it('a field that somebody changes meanwhile, and nothing is left', async () => {
    const before = c.rows('SELECT id FROM fields');
    const { store } = s.running.parts;
    meanwhile(() => { store.structure(s.base as Id<'base'>, (db) => { db.prepare("UPDATE fields SET options = json_set(options, '$.max', 9) WHERE id = ?").run(s.f['rating']!); return { value: null }; }); });
    await refused(s.send('ada', 'POST', at(s.f['rating']!), {}), 'conflict', /in the meantime/);
    expect(c.rows('SELECT id FROM fields')).toEqual(before);
    expect(c.rows("SELECT count(*) AS n FROM records, json_each(records.cells) c WHERE c.key NOT IN (SELECT id FROM fields)")).toEqual([{ n: 0 }]);
  });
});
