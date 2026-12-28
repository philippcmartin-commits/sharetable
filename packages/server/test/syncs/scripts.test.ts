import { constants } from 'node:os';
import type { Id } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { script, standIn } from '../scripts/world.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

/** Scripts in the base of the copy. Each run tries all its calls, and says of each what came of it. */
let h: House;
let copy: Copy;
let rows: Id<'record'>[];
let start: { id: Id<'table'>; fields: Id<'field'>[] };
let title: Id<'field'>;
let hours: Id<'field'>;
beforeAll(async () => {
  h = await house({ scripts: { command: () => standIn(), priority: constants.priority.PRIORITY_NORMAL } });
  const { work, clients } = h;
  for (const name of ['Poster', 'Flyer']) await work.add(work.tasks, { [work.name]: name, [work.hours]: 1 });
  copy = await h.sync([work.name, work.hours], { back: [work.name] });
  [title, hours] = [copy.of(work.name), copy.of(work.hours)];
  rows = (await h.rows(clients, copy.tableId)).map(({ id }) => id);
  start = await h.table(clients, 'Start', [{ name: 'Go', type: 'text', options: {} }]);
});

/** Runs these calls one after the other in one script, and answers "done" or the refusal for each. */
async function tried(...calls: [name: string, ask: object][]): Promise<string[]> {
  const { work, clients } = h;
  const all = `/bases/${clients}/automations`;
  const code = `for (const [name, ask] of ${JSON.stringify(calls)}) { try { await call(name, { tableId: "${copy.tableId}", ...ask }); log("done"); } catch (error) { log(error.message); } }`;
  const { id } = await work.must('ada', 'POST', all, { name: 'Script', draft: { trigger: { type: 'recordCreated', tableId: start.id }, steps: [script(code)] } });
  await work.must('ada', 'POST', `${all}/${id}/publish`, { andSwitchOn: true });
  await h.add(clients, start.id, { [start.fields[0]!]: 'Go' });
  await h.settled();
  await work.must('ada', 'POST', `${all}/${id}/state`, { on: false });
  const [run] = (await work.must('ada', 'GET', `/bases/${clients}/runs?automationId=${id}`)).runs;
  return String((await work.must('ada', 'GET', `/bases/${clients}/runs/${run.id}`)).steps[0].console).split('\n');
}
const source = () => h.rows(h.work.base, h.work.tasks);

describe('a script that writes to a copy', () => {
  it('changes only what goes back, and makes and deletes nothing that the sync doesn\'t take', async () => {
    const said = await tried(
      ['updateRecords', { records: [{ id: rows[0], fields: { [title]: 'By script' } }] }],
      ['updateRecords', { records: [{ id: rows[0], fields: { [hours]: 5 } }] }],
      // All or nothing: the allowed half of it isn't saved either.
      ['updateRecords', { records: [{ id: rows[1], fields: { [title]: 'Half' } }, { id: rows[0], fields: { [hours]: 5 } }] }],
      ['createRecords', { records: [{ [title]: 'New' }] }],
      ['deleteRecords', { recordIds: [rows[0]] }],
    );
    const [closed, role] = [expect.stringContaining('You can read this field but not change it'), 'Your role does not allow this.'];
    expect(said).toEqual(['done', closed, closed, role, role]);
    const both = [{ [h.work.name]: 'By script', [h.work.hours]: 1 }, { [h.work.name]: 'Flyer', [h.work.hours]: 1 }];
    expect((await source()).map(({ fields }) => fields)).toMatchObject(both);
    expect((await h.rows(h.clients, copy.tableId)).map(({ id, fields }) => [id, fields[title], fields[hours]])).toEqual([[rows[0], 'By script', 1], [rows[1], 'Flyer', 1]]);
  });
  it('is held to that while the sync rests as well', async () => {
    const at = `${h.syncsOf(h.clients)}/${copy.id}`;
    await h.work.must('ada', 'POST', `${at}/pause`);
    const said = await tried(['updateRecords', { records: [{ id: rows[0], fields: { [hours]: 7 } }] }], ['createRecords', { records: [{ [title]: 'New' }] }], ['deleteRecords', { recordIds: [rows[0]] }]);
    await h.work.must('ada', 'POST', `${at}/resume`);
    expect(said).toHaveLength(3);
    expect(said).not.toContain('done');
    await h.settled();
    expect(await h.column(h.clients, copy.tableId, hours)).toEqual([1, 1]);
  });
  it('makes and deletes records on both sides once the sync takes that', async () => {
    await h.work.must('ada', 'PATCH', `${h.syncsOf(h.clients)}/${copy.id}`, { mayCreate: true, mayDelete: true });
    expect(await tried(['createRecords', { records: [{ [title]: 'Made' }] }], ['deleteRecords', { recordIds: [rows[1]] }])).toEqual(['done', 'done']);
    expect((await source()).map(({ fields }) => fields[h.work.name])).toEqual(['By script', 'Made']);
  });
});
