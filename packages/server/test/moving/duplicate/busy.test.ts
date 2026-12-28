import type { Id } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { studio } from '../../pages/studio.ts';
import { copying } from './copying.ts';

/** Numbers that look random and are the same in each run. */
function dice(seed: number): (below: number) => number {
  let at = seed;
  return (below) => { at = (at * 48_271) % 2_147_483_647; return at % below; };
}

it('while others write, delete and bring back, memory and disk stay the same, and nothing is lost or left over', async () => {
  const s = await studio();
  const c = copying(s);
  const table = async (name: string, ...fields: object[]) => (await s.must('ada', 'POST', `${s.inBase}/tables`, { name, fields: [{ name: 'Name', type: 'text', options: {} }, ...fields] })).id as Id<'table'>;
  const [other, things] = [await table('Other'), await table('Things', { name: 'Number', type: 'number', options: { precision: 0 } })];
  const link = await s.link(things, other, 'Link');
  const ids = Object.fromEntries(Object.entries(c.fields(things)).map(([name, row]) => [name, String(row['id'])]));
  const [name, number] = [ids['Name']!, ids['Number']!];
  await s.field(things, 'Double', 'formula', { formula: `{${number}} * 2` });
  const add = async (to: string, count: number, fields: (index: number) => object): Promise<string[]> => {
    const made: string[] = [];
    for (let from = 0; from < count; from += 50) made.push(...(await s.must('ada', 'POST', s.records(to as Id<'table'>), { records: Array.from({ length: Math.min(50, count - from) }, (_, at) => ({ fields: fields(from + at) })) })).records.map(({ id }: { id: string }) => id));
    return made;
  };
  const others = await add(other, 50, () => ({}));
  const records = await add(things, 1500, (index) => ({ [name]: `Thing ${index}`, [number]: index, [link]: [{ id: others[index % 50] }] }));

  const [roll, last, state] = [dice(7), new Map<string, number>(), { isOver: false, writes: 0 }];
  /** Each writer has records of its own, so the last value of each is known. */
  const writer = async (own: number): Promise<void> => {
    while (!state.isOver) {
      const id = records[roll(records.length / 4) * 4 + own]!;
      const what = roll(10);
      if (what === 0) {
        await s.must('ada', 'POST', `${s.records(things)}/delete`, { ids: [id] });
        await s.must('ada', 'POST', `${s.inBase}/trash/restore`, { ids: [id] });
      } else if (what === 1) await s.must('ada', 'PATCH', s.records(things), { records: [{ id, fields: { [link]: [{ id: others[roll(50)] }] } }] });
      else { const value = roll(1_000_000); await s.must('ada', 'PATCH', s.records(things), { records: [{ id, fields: { [number]: value } }] }); last.set(id, value); }
      state.writes += 1;
    }
  };
  const writers = [0, 1, 2, 3].map(writer);
  const made: { table: Id<'table'>[]; fields: string[] } = { table: [], fields: [] };
  for (let round = 0; round < 2; round += 1) {
    made.fields.push(await c.field(things, number, { name: `Number ${round}` }), await c.field(things, link, { name: `Link ${round}` }));
    made.table.push(await c.table(things));
  }
  state.isOver = true;
  await Promise.all(writers);
  await s.running.parts.moving.settled();
  expect(state.writes).toBeGreaterThan(50);

  const tables = [things, other, ...made.table];
  const look = async () => { const seen: object[] = []; for (const id of tables) seen.push(await all(id)); return seen; };
  const all = async (id: string): Promise<Record<string, unknown>> => {
    const found: Record<string, unknown> = {};
    for (let cursor: string | null | undefined; cursor !== null;) {
      const answer: { records: { id: string; fields: object }[]; cursor: string | null } = await s.must('ada', 'POST', `${s.records(id as Id<'table'>)}/query`, cursor ? { cursor } : {});
      for (const record of answer.records) found[record.id] = record.fields;
      ({ cursor } = answer);
    }
    return found;
  };
  const inMemory = await look();
  s.running.parts.store.memory.schemaChanged(s.base as Id<'base'>, { tables, blank: new Set() });
  expect(await look()).toEqual(inMemory);
  const now = inMemory[0] as Record<string, Record<string, unknown>>;
  expect(Object.keys(now)).toHaveLength(1500);
  for (const [id, value] of last) expect(now[id]?.[number]).toBe(value);
  for (const copy of made.table) {
    const [rows, mine] = [c.records(copy), c.fields(copy)];
    // Each writer can have one record in the trash at the moment of the copy.
    expect(rows.length).toBeGreaterThanOrEqual(1496);
    // Results belong to the values beside them.
    for (const { cells, computed } of rows) expect(computed[mine['Double']?.['id']]).toBe(cells[mine['Number']?.['id']] * 2);
  }
  expect(c.rows('SELECT count(*) AS n FROM records, json_each(records.cells) c WHERE c.key NOT IN (SELECT id FROM fields)')).toEqual([{ n: 0 }]);
  expect(c.rows('SELECT count(*) AS n FROM bases WHERE arriving = 1')).toEqual([{ n: 0 }]);
}, 60_000);
