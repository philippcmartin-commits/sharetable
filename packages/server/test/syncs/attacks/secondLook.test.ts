import type { Cause, Id } from '@sharetable/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { emptyRecord } from '../../../src/data/records/create.ts';
import { setLinks } from '../../../src/data/records/links.ts';
import type { Stage } from '../../../src/data/memory/stage.ts';
import type { LinkField } from '../../../src/data/memory/schema.ts';
import { house } from '../house.ts';
import type { House } from '../house.ts';

/** Ways around the fixes for strangers, circles and names, by somebody who read them. */
const DAY = 86_400_000;
const ALL = ['record.read', 'record.create', 'record.update', 'record.delete', 'view.manage', 'schema.manage', 'access.manage', 'export'];
const STRANGER: Cause = { userId: null, via: 'form' };
const text = (name: string) => ({ name, type: 'text', options: {} });
const linkTo = (name: string, tableId: string) => ({ name, type: 'link', options: { tableId, withReverse: false, single: false } });
let h: House;
beforeEach(async () => { h = await house(); });
/** Who is said to have begun what happened in this table. */
const causes = (tableId: string): Cause[] => h.work.db.prepare('SELECT cause FROM events WHERE table_id = ? ORDER BY seq').all(tableId).map((row) => JSON.parse(String(row['cause'])));
/** As a request saves it, but at once: what comes in the same moment is there before any sync has its turn. */
const save = <T>(cause: Cause, work: (stage: Stage) => T): T => h.work.running.parts.store.transaction(h.work.base as Id<'base'>, cause, work, (value) => value);
const make = (cause: Cause, tableId: Id<'table'>, cells: Record<string, string>, links: Record<string, Id<'record'>[]> = {}): Id<'record'> => save(cause, (stage) => {
  const { id } = emptyRecord(stage, tableId, cause.userId);
  for (const [fieldId, cell] of Object.entries(cells)) stage.setCell(tableId, id, fieldId as Id<'field'>, cell, true);
  for (const [fieldId, ids] of Object.entries(links)) setLinks(stage, stage.schema.fields.get(fieldId as Id<'field'>) as LinkField, id, ids);
  return id;
});

describe('an answer of a stranger that a sync brings into the copy', () => {
  it('stays one while the sync rests, and when a person changes the record before it goes on', async () => {
    const copy = await h.sync([h.work.name, h.work.notes]);
    const path = `${h.syncsOf(h.clients)}/${copy.id}`;
    await h.work.must('ada', 'POST', `${path}/pause`);
    const id = make(STRANGER, h.work.tasks, { [h.work.name]: 'x' });
    await h.work.change(id, { [h.work.notes]: 'seen' });
    await h.work.must('ada', 'POST', `${path}/resume`);
    await h.settled();
    expect(causes(copy.tableId)).toMatchObject([{ byStranger: true }]);
  });
  it('stays one, and is nobody else\'s, when it links to a record that a person made a moment before', async () => {
    const { work } = h;
    const firms = await h.table(work.base, 'Firms', [text('Firm')]);
    const link = await h.field(work.base, work.tasks, linkTo('For', firms.id));
    await h.sync(firms.fields, { from: firms.id });
    const copy = await h.sync([work.name, link]);
    const ada = work.gate().cause.userId;
    const elm = make({ userId: ada, via: 'app' }, firms.id, { [firms.fields[0]!]: 'Elm' });
    make(STRANGER, work.tasks, { [work.name]: 'x' }, { [link]: [elm] });
    await h.settled();
    const [first] = causes(copy.tableId);
    expect(first).toMatchObject({ userId: null, byStranger: true });
  });
  it('stays one when a person changed the same record a moment before, and much else happened in between', async () => {
    const { work } = h;
    const firms = await h.table(work.base, 'Firms', [text('Firm'), text('City')]);
    const [firm, city] = firms.fields as [Id<'field'>, Id<'field'>];
    const link = await h.field(work.base, work.tasks, { name: 'For', type: 'link', options: { tableId: firms.id, withReverse: true, single: false } });
    const reverse = String(work.db.prepare("SELECT id FROM fields WHERE table_id = ? AND type = 'link'").get(firms.id)?.['id']);
    const elm = await work.add(firms.id, { [firm]: 'Elm' });
    const copy = await h.sync([firm, city, reverse], { from: firms.id });
    const before = causes(copy.tableId).length;
    const ada: Cause = { userId: work.gate().cause.userId, via: 'app' };
    save(ada, (stage) => { stage.setCell(firms.id, elm, city, 'Bonn', true); });
    save(ada, (stage) => { for (let nr = 0; nr < 1500; nr += 1) stage.setCell(firms.id, emptyRecord(stage, firms.id, ada.userId).id, firm, `Firm ${nr}`, true); });
    make(STRANGER, work.tasks, { [work.name]: 'x' }, { [link]: [elm] });
    await h.settled();
    const id = (await h.rows(h.clients, copy.tableId))[0]!.id;
    expect((await h.column(h.clients, copy.tableId, copy.of(reverse)))[0]).toBe('x');
    const said = work.db.prepare('SELECT cause FROM events WHERE table_id = ? AND record_id = ? ORDER BY seq').all(copy.tableId, id).slice(before).map((row) => JSON.parse(String(row['cause'])));
    expect(said.some((cause: Cause) => cause.byStranger === true), JSON.stringify(said)).toBe(true);
  });
  it('stays one when it only matches the conditions on a later day', async () => {
    const { work } = h;
    const day = await h.field(work.base, work.tasks, { name: 'Day', type: 'date', options: { format: 'iso' } });
    const copy = await h.sync([work.name], { conditions: { match: 'all', items: [{ fieldId: day, operator: 'is', value: { mode: 'today', timeZone: 'UTC' } }] } });
    make(STRANGER, work.tasks, { [work.name]: 'x', [day]: new Date(work.clock.ms + DAY).toISOString().slice(0, 10) });
    await h.settled();
    expect(causes(copy.tableId)).toEqual([]);
    work.clock.ms += DAY;
    work.running.parts.syncs.tick();
    await h.settled();
    expect(causes(copy.tableId)).toMatchObject([{ byStranger: true }]);
  });
});

describe('names of a table that is closed to whoever manages both bases', () => {
  it('do not come through the sync of somebody else once the linked copy beside it rests or is ended', async () => {
    const { work, clients } = h;
    const secret = await h.table(work.base, 'Secret', [text('Code'), text('Ref')]);
    const [code, ref] = secret.fields as [Id<'field'>, Id<'field'>];
    const link = await h.field(work.base, work.tasks, linkTo('S', secret.id));
    await work.add(work.tasks, { [work.name]: 'Poster', [link]: [await work.add(secret.id, { [code]: 'REDFOX', [ref]: 'r1' })] });
    const max = await work.person('max', null);
    const role = (await work.must('ada', 'POST', '/roles', { name: 'Runs a base', rank: 70, permissions: ALL })).id;
    for (const base of [work.base, clients]) await h.grant(max, base, role);
    await work.must('ada', 'PUT', `/bases/${work.base}/access`, { principal: { type: 'user', id: max }, scope: { level: 'table', id: secret.id }, role: 'none' });
    await work.signIn('max');
    // Ada keeps both, and left the names out.
    const beside = await h.sync([ref], { from: secret.id });
    const copy = await h.sync([work.name, link]);
    const path = (id: string, what = '') => `${h.syncsOf(clients)}/${id}${what}`;
    const inCopy = () => JSON.stringify(h.work.db.prepare('SELECT r.cells FROM records r JOIN tables t ON t.id = r.table_id WHERE t.base_id = ?').all(clients));
    const said: number[] = [];
    const around = async () => {
      await h.settled();
      said.push((await work.send('max', 'PATCH', path(copy.id), { fields: [{ fieldId: work.name }] })).status);
      await h.settled();
      said.push((await work.send('max', 'PATCH', path(copy.id), { fields: [{ fieldId: work.name }, { fieldId: link }] })).status);
      await h.settled();
      expect(inCopy()).not.toMatch(/REDFOX/);
    };
    await around();
    await work.must('max', 'POST', path(beside.id, '/pause'));
    await h.settled();
    said.push((await work.send('max', 'POST', path(copy.id, '/takeOver'))).status);
    said.push((await work.send('max', 'DELETE', path(beside.id))).status);
    await h.settled();
    expect(inCopy()).not.toMatch(/REDFOX/);
    await around();
    expect(said).toEqual([200, 200, 403, 200, 200, 403]);
  });
});
