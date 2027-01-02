import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import type { FieldDescription, Id } from '@toastable/shared';
import { cellText } from '@toastable/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

/** In which zone a copy shows its times (decision 035). "Work" is in New York here, "Clients" in Berlin. */
const [NEW_YORK, BERLIN, KOLKATA] = ['America/New_York', 'Europe/Berlin', 'Asia/Kolkata'];
/** An hour that comes twice and one after a skipped hour, in both places, and an ordinary one. */
const MOMENTS = ['2026-03-08T07:30:00.000Z', '2026-03-29T01:30:00.000Z', '2026-10-25T00:30:00.000Z', '2026-10-25T01:30:00.000Z', '2026-11-01T05:30:00.000Z', '2026-11-01T06:30:00.000Z', '2026-12-14T19:00:00.000Z'];
let h: House;
let when: Id<'field'>;
const time = (timeZone: string | null = null) => ({ type: 'dateTime', options: { format: 'iso', hour12: false, timeZone } });
const describeBase = (base: string, who = 'ada') => h.work.must(who, 'GET', `/bases/${base}`);
async function fieldOf(base: string, tableId: string, id: string): Promise<{ field: FieldDescription; base: any }> {
  const found = await describeBase(base);
  return { base: found, field: found.tables.find((table: { id: string }) => table.id === tableId).fields.find((field: { id: string }) => field.id === id) };
}
/** What people read in the cells of a column. */
async function shown(base: string, tableId: string, id: string): Promise<string[]> {
  const { field, base: described } = await fieldOf(base, tableId, id);
  return (await h.column(base, tableId, id)).map((value) => cellText(field, value as never, { timeZone: described.timeZone, fieldById: () => undefined } as never));
}
const zoneIn = async (copy: Copy, id: string, base: string = h.clients) => ((await fieldOf(base, copy.tableId, copy.of(id))).field.options as { timeZone?: string | null }).timeZone;
const move = async (base: string, timeZone: string) => { await h.work.must('ada', 'PATCH', `/bases/${base}`, { timeZone }); await h.settled(); };
const setField = async (base: string, tableId: string, id: string, field: object) => { await h.work.must('ada', 'PATCH', `${h.tableOf(base, tableId)}/fields/${id}`, { field }); await h.settled(); };
const choose = (copy: Copy, zones: object[], who = 'ada') => h.work.send(who, 'PATCH', `${h.syncsOf(h.clients)}/${copy.id}`, { zones });

beforeEach(async () => {
  h = await house();
  await move(h.work.base, NEW_YORK);
  when = await h.field(h.work.base, h.work.tasks, { name: 'When', ...time() });
  for (const at of MOMENTS) await h.work.add(h.work.tasks, { [h.work.name]: at, [when]: at });
});

describe('a copy in a base with another zone', () => {
  it('shows the same times as the source, around every change of the clocks', async () => {
    const copy = await h.sync([h.work.name, when]);
    expect(await zoneIn(copy, when)).toBe(NEW_YORK);
    expect(await h.column(h.clients, copy.tableId, copy.of(when))).toEqual(MOMENTS);
    const there = await shown(h.work.base, h.work.tasks, when);
    expect(await shown(h.clients, copy.tableId, copy.of(when))).toEqual(there);
    expect([there[0], there.at(-1)]).toEqual(['2026-03-08 03:30', '2026-12-14 14:00']);
  });
  it('names the zone for when a record was made or changed, and for results of formulas', async () => {
    const made = await h.field(h.work.base, h.work.tasks, { name: 'Made', type: 'createdTime', options: { withTime: true } });
    const own = await h.field(h.work.base, h.work.tasks, { name: 'Made there', type: 'createdTime', options: { withTime: true, timeZone: KOLKATA } });
    const changed = await h.field(h.work.base, h.work.tasks, { name: 'Changed', type: 'modifiedTime', options: { withTime: true, watchedFieldIds: null } });
    const result = await h.field(h.work.base, h.work.tasks, { name: 'Later', type: 'formula', options: { formula: "DATEADD({When}, 1, 'hours')", timeZone: 'UTC' } });
    const copy = await h.sync([h.work.name, made, own, changed, result]);
    expect(await Promise.all([made, own, changed, result].map((id) => zoneIn(copy, id)))).toEqual([NEW_YORK, KOLKATA, NEW_YORK, 'UTC']);
    expect((await h.view(copy.id)).zones?.fields.map(({ sourceFieldId }) => sourceFieldId)).toEqual([made, changed]);
  });
  it('gives moments back as they are, through two syncs', async () => {
    const first = await h.sync([h.work.name, when], { back: [when] });
    const third = (await h.work.must('ada', 'POST', `/workspaces/${h.work.workspaceId}/bases`, { name: 'Third', timeZone: KOLKATA })).id;
    const second = await h.sync([first.of(h.work.name), first.of(when)], { from: first.tableId, into: third, back: [first.of(when)] });
    const inThird = second.of(first.of(when));
    expect(await zoneIn(second, first.of(when), third)).toBe(NEW_YORK);
    const rows = await h.rows(third, second.tableId);
    for (const [index, row] of rows.entries()) await h.change(third, second.tableId, row.id, { [inThird]: MOMENTS[(index + 3) % MOMENTS.length] });
    await h.settled();
    const turned = MOMENTS.map((_, index) => MOMENTS[(index + 3) % MOMENTS.length]);
    expect(await h.column(h.work.base, h.work.tasks, when)).toEqual(turned);
    expect(await h.column(h.clients, first.tableId, first.of(when))).toEqual(turned);
    // The zone at the beginning of the chain goes through all of it, although no record changes.
    await move(h.work.base, 'UTC');
    expect([await zoneIn(first, when), await zoneIn(second, first.of(when), third)]).toEqual(['UTC', 'UTC']);
  });
});

describe('a zone that changes later', () => {
  it('follows the base of the source, and a zone in the field of the source always wins', async () => {
    const copy = await h.sync([h.work.name, when], { zones: [{ fieldId: when, timeZone: BERLIN }] });
    expect(await zoneIn(copy, when)).toBe(BERLIN);
    await setField(h.work.base, h.work.tasks, when, time(KOLKATA));
    expect(await zoneIn(copy, when)).toBe(KOLKATA);
    await setField(h.work.base, h.work.tasks, when, time());
    expect(await zoneIn(copy, when)).toBe(BERLIN);
    expect((await choose(copy, [{ fieldId: when, timeZone: 'source' }])).status).toBe(200);
    await h.settled();
    expect(await zoneIn(copy, when)).toBe(NEW_YORK);
    await move(h.work.base, 'UTC');
    expect(await zoneIn(copy, when)).toBe('UTC');
  });
  it('writes names of linked records anew', async () => {
    const dates = await h.table(h.work.base, 'Dates', [{ name: 'At', ...time() }]);
    const link = await h.field(h.work.base, h.work.tasks, { name: 'Date', type: 'link', options: { tableId: dates.id, withReverse: false, single: false } });
    const date = await h.work.add(dates.id, { [dates.fields[0]!]: '2026-12-14T19:00:00.000Z' });
    await h.work.add(h.work.tasks, { [h.work.name]: 'Linked', [link]: [date] });
    const copy = await h.sync([h.work.name, link]);
    const last = async () => (await h.column(h.clients, copy.tableId, copy.of(link))).at(-1);
    expect(await last()).toBe('2026-12-14 14:00');
    await move(h.work.base, KOLKATA);
    expect(await last()).toBe('2026-12-15 00:30');
  });
});

describe('the question', () => {
  it('is only asked while clocks differ and nobody has answered', async () => {
    await move(h.work.base, 'Europe/Paris');
    const copy = await h.sync([h.work.name, when]);
    const asks = async () => (await h.view(copy.id)).zones;
    expect(await asks()).toBeNull();
    await move(h.work.base, NEW_YORK);
    expect(await asks()).toEqual({ source: NEW_YORK, copy: BERLIN, mayWrite: true, fields: [{ sourceFieldId: when, fieldId: copy.of(when) }] });
    expect((await choose(copy, [{ fieldId: when, timeZone: 'source' }])).status).toBe(200);
    expect(await asks()).toBeNull();
    expect((await h.view(copy.id)).fields.find(({ sourceFieldId }) => sourceFieldId === when)).toMatchObject({ zone: 'source' });
  });
  it('ends for every sync of the field once the source names the zone', async () => {
    const [one, two] = [await h.sync([h.work.name, when]), await h.sync([h.work.name, when], { name: 'Second' })];
    expect((await choose(one, [{ fieldId: when, timeZone: 'source', inSource: true }])).status).toBe(200);
    await h.settled();
    expect((await fieldOf(h.work.base, h.work.tasks, when)).field.options).toMatchObject({ timeZone: NEW_YORK });
    expect([(await h.view(one.id)).zones, (await h.view(two.id)).zones]).toEqual([null, null]);
  });
  it('refuses a zone for a field that is not in the sync or has no time, and one for the source without the right to change it', async () => {
    const copy = await h.sync([h.work.name, when]);
    for (const fieldId of [h.work.hours, h.work.name]) {
      const reply = await choose(copy, [{ fieldId, timeZone: BERLIN }]);
      expect([reply.status, reply.body.error.code, reply.body.error.path]).toEqual([422, 'invalidValue', ['zones', 0, 'fieldId']]);
    }
    expect((await choose(copy, [{ fieldId: when, timeZone: 'Mars/Base' }])).status).toBe(400);
    expect(await zoneIn(copy, when)).toBe(NEW_YORK);
  });
  it('tells nobody the zone of a base that they can\'t open', async () => {
    const copy = await h.sync([h.work.name, when]);
    const ben = await h.work.person('ben', null);
    await h.grant(ben, h.clients, 'owner');
    await h.work.signIn('ben');
    expect((await h.view(copy.id, h.clients, 'ben')).zones).toEqual({ source: null, copy: BERLIN, mayWrite: false, fields: [{ sourceFieldId: null, fieldId: copy.of(when) }] });
    expect((await choose(copy, [{ fieldId: when, timeZone: BERLIN, inSource: true }], 'ben')).status).toBeGreaterThanOrEqual(400);
    expect(await zoneIn(copy, when)).toBe(NEW_YORK);
  });
});

it('an installation from before shows the right times at the next start, also through a chain and while a sync rests', async () => {
  const first = await h.sync([h.work.name, when]);
  const third = (await h.work.must('ada', 'POST', `/workspaces/${h.work.workspaceId}/bases`, { name: 'Third', timeZone: KOLKATA })).id;
  const second = await h.sync([first.of(h.work.name), first.of(when)], { from: first.tableId, into: third });
  await h.work.must('ada', 'POST', `${h.syncsOf(third)}/${second.id}/pause`);
  const copies = [first.of(when), second.of(first.of(when))];
  await h.work.restart(() => {
    const db = new DatabaseSync(join(h.work.folder, 'toastable.db'));
    db.prepare("UPDATE fields SET options = json_set(options, '$.timeZone', null) WHERE id IN (?, ?)").run(...copies as [string, string]);
    db.exec('ALTER TABLE sync_fields DROP COLUMN time_zone; DROP INDEX account_links_account; ALTER TABLE account_links DROP COLUMN account_id; PRAGMA user_version = 24;');
    db.close();
  });
  await h.settled();
  const zones = copies.map((id) => JSON.parse(String(h.work.db.prepare('SELECT options FROM fields WHERE id = ?').get(id)?.['options'])));
  expect(zones).toEqual([time(NEW_YORK).options, time(NEW_YORK).options]);
  expect((await h.view(first.id)).zones?.fields).toHaveLength(1);
});
