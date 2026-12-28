import type { Id, SyncView } from '@sharetable/shared';
import { SYNC_LIMITS, newId } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { readSync } from '../../src/data/syncs/rows.ts';
import { viewOf } from '../../src/data/syncs/views.ts';
import { refused } from '../automationApi/office.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

let h: House;
let mia: Id<'user'>;
let copy: Copy;
beforeAll(async () => {
  h = await house();
  mia = await h.work.person('mia', null);
  await h.grant(mia, h.clients, 'owner');
  await h.work.signIn('mia');
  for (let number = 0; number < 7; number += 1) await h.work.add(h.work.tasks, { [h.work.name]: `Task ${number}`, [h.work.hours]: number });
  copy = await h.sync([h.work.name], { conditions: { match: 'all', items: [{ fieldId: h.work.hours, operator: 'gt', value: 5 }] } });
});
const viewAs = (who: Id<'user'> | null, baseId: string, progress: { done: number; total: number }): SyncView => {
  const { store } = h.work.running.parts;
  const gate = who ? store.gatesNow!()(who)! : h.work.gate();
  return viewOf(store, { gate, may: () => true }, readSync(h.work.db, copy.id)!, baseId as Id<'base'>, () => progress);
};

describe('how far a comparison is', () => {
  it('does not tell somebody who cannot open the source how many records it has', async () => {
    expect((await h.rows(h.clients, copy.tableId, 'mia')).length).toBe(1);
    // Asked for by herself: she manages access in the base of the copy.
    const view = await h.work.must('mia', 'POST', `${h.syncsOf(h.clients)}/${copy.id}/compare`);
    expect(view.source).toBeNull();
    expect(view.progress).toEqual({ share: 0 });
    expect(view.progress?.total ?? 0).toBeLessThan(7);
    await h.settled();
  });
  it('is said in tenths there, and in numbers to whoever sees all records of both', () => {
    for (const [done, share] of [[0, 0], [50, 0], [137, 0.1], [999, 0.7], [1370, 1], [1500, 1]] as const) expect(viewAs(mia, h.clients, { done, total: 1370 }).progress).toEqual({ share });
    expect(viewAs(mia, h.clients, { done: 0, total: 0 }).progress).toEqual({ share: 0 });
    expect(viewAs(null, h.clients, { done: 50, total: 1370 }).progress).toEqual({ done: 50, total: 1370 });
  });
  it('is said in tenths to somebody who can open the source but not see all its records', async () => {
    const { work } = h;
    await work.must('ada', 'PUT', `/bases/${work.base}/access`, { principal: { type: 'user', id: mia }, scope: { level: 'base', id: work.base }, role: 'editor' });
    expect(viewAs(mia, h.clients, { done: 50, total: 1370 }).progress).toEqual({ done: 50, total: 1370 });
    await work.must('ada', 'PUT', `/bases/${work.base}/record-rules`, { principal: { type: 'user', id: mia }, tableId: work.tasks, records: { match: 'all', items: [{ fieldId: work.hours, operator: 'gt', value: 5 }] } });
    expect(viewAs(mia, h.clients, { done: 50, total: 1370 })).toMatchObject({ source: { tableId: work.tasks }, progress: { share: 0 } });
  });
});

describe('fields that a person sees on neither side', () => {
  it('are neither counted nor described, only that there are some', async () => {
    const { work, clients } = h;
    // He manages access in the base of the copy, but in this one table he is only an editor, so rules hold for him there.
    const max = await work.person('max', null);
    await h.grant(max, clients, 'owner');
    const own = await h.sync([work.name, work.notes, work.hours]);
    await work.must('ada', 'PUT', `/bases/${clients}/access`, { principal: { type: 'user', id: max }, scope: { level: 'table', id: own.tableId }, role: 'editor' });
    await work.signIn('max');
    expect(await h.view(own.id, clients, 'max')).not.toHaveProperty('hasHiddenFields');
    for (const field of [work.notes, work.hours]) await work.must('ada', 'PUT', `/bases/${clients}/field-rules`, { fieldId: own.of(field), principal: { type: 'user', id: max }, access: 'hidden' });
    const view = await h.view(own.id, clients, 'max');
    expect(view.fields).toEqual([{ sourceFieldId: null, fieldId: own.of(work.name), how: 'same', goesBack: false }]);
    expect(view.hasHiddenFields).toBe(true);
    expect((await h.view(own.id)).fields).toHaveLength(3);
  });
});

describe('the number of syncs', () => {
  it('has a limit for a table and for a base, and says what to do', async () => {
    const own = await house();
    const { work, clients } = own;
    const ada = String(work.db.prepare('SELECT id FROM users').get()?.['id']);
    /** Ones that rest, straight into the database. */
    const fill = (count: number, sourceTableId: () => string): void => {
      for (let number = 0; number < count; number += 1) {
        const tableId = newId('table');
        work.db.prepare("INSERT INTO tables (id, base_id, name, description, position, created_at) VALUES (?, ?, ?, '', 1, 't')").run(tableId, clients, tableId);
        work.db.prepare(`INSERT INTO syncs (id, source_base_id, source_table_id, base_id, table_id, keeper_id, may_create, may_delete, may_add_options, state, reason, seen_seq, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 'paused', 'byPerson', 0, 't')`).run(newId('sync'), work.base, sourceTableId(), clients, tableId, ada);
      }
    };
    const make = (sourceTableId: string, fieldId: string) => work.send('ada', 'POST', own.syncsOf(clients), { sourceTableId, fields: [{ fieldId }] });
    fill(SYNC_LIMITS.ofTable - 1, () => work.tasks);
    expect((await make(work.tasks, work.name)).status).toBe(200);
    await refused(make(work.tasks, work.name), 'conflict', /source of 50 syncs at most/);
    fill(SYNC_LIMITS.ofBase - SYNC_LIMITS.ofTable - 1, () => newId('table'));
    expect((await make(work.log, work.entry)).status).toBe(200);
    await refused(make(work.log, work.entry), 'conflict', /can have 200 syncs at most/);
    await own.settled();
  });
});
