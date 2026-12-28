import type { Id } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { house } from './house.ts';
import type { Copy, House, Row } from './house.ts';

/** The same numbers for the same seed, so a failure can be repeated. */
const dice = (seed: number) => { let state = seed; return (below: number): number => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return (state >>> 8) % below; }; };
interface Pair { copy: Copy; source: Id<'table'>; fields: readonly string[] }

/** What both sides say, with IDs of records and fields as in the source. */
async function bothSides(h: House, { copy, source, fields }: Pair, matches: (row: Row) => boolean) {
  const pairs = new Map(h.work.db.prepare('SELECT source_id, copy_id FROM sync_pairs p JOIN syncs s ON s.id = p.sync_id WHERE s.base_id = ?').all(h.clients).map((row) => [String(row['copy_id']), String(row['source_id'])]));
  const plain = (value: unknown, known?: Map<string, string>): unknown => {
    if (Array.isArray(value)) return value.map((one: { id: string }) => known?.get(one.id) ?? one.id).sort();
    return value !== null && typeof value === 'object' ? (value as { id: string }).id : value ?? null;
  };
  const there = (await h.rows(h.work.base, source)).filter(matches).map((row) => [row.id, ...fields.map((id) => plain(row.fields[id]))]);
  const here = (await h.rows(h.clients, copy.tableId)).map((row) => [pairs.get(row.id), ...fields.map((id) => plain(row.fields[copy.of(id)], pairs))]);
  const sorted = (rows: unknown[][]) => rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return { there: sorted(there), here: sorted(here) };
}

describe('many edits on both sides in any order', () => {
  it.each([1, 7, 2026])('end with the same on both sides and nothing more to do (seed %i)', async (seed) => {
    const h = await house();
    const roll = dice(seed);
    const { work, clients } = h;
    const { id: people, fields: [person] } = await h.table(work.base, 'People', [{ name: 'Person', type: 'text', options: {} }]) as { id: Id<'table'>; fields: [Id<'field'>] };
    const owner = await h.field(work.base, work.tasks, { name: 'Owner', type: 'link', options: { tableId: people } });
    const options = (JSON.parse(String(work.db.prepare('SELECT options FROM fields WHERE id = ?').get(work.status)?.['options'])) as { options: { id: string }[] }).options.map(({ id }) => id);
    for (const name of ['Nora', 'Omar', 'Pia']) await h.add(work.base, people, { [person]: name });
    for (let nr = 0; nr < 12; nr += 1) await work.add(work.tasks, { [work.name]: `Task ${nr}`, [work.hours]: nr, [work.status]: options[nr % 2] });
    const all = { mayCreate: true, mayDelete: true };
    const fields = [work.name, work.hours, work.status, owner];
    const tasks: Pair = { copy: await h.sync(fields, { back: fields, ...all, conditions: { match: 'all', items: [{ fieldId: work.status, operator: 'is', value: options[0] }] } }), source: work.tasks, fields };
    const persons: Pair = { copy: await h.sync([person], { from: people, back: [person], ...all }), source: people, fields: [person] };

    const edit = async (inCopy: boolean, nr: number): Promise<void> => {
      const { copy, source, fields: known } = roll(5) === 0 ? persons : tasks;
      const [base, tableId] = inCopy ? [clients, copy.tableId] as const : [work.base, source] as const;
      const at = (id: string): string => (inCopy ? copy.of(id) : id);
      const rows = await h.rows(base, tableId);
      const one = rows[roll(Math.max(rows.length, 1))];
      const links = async (): Promise<string[]> => (await h.rows(base, inCopy ? persons.copy.tableId : people)).filter(() => roll(2) === 0).map(({ id }) => id);
      const values: Record<string, () => unknown> = { [work.name]: () => `Edit ${nr}`, [person]: () => `Person ${nr}`, [work.hours]: () => (roll(4) === 0 ? null : roll(100)), [work.status]: () => options[roll(4) === 0 ? 1 : 0], [owner]: () => links() };
      const kind = roll(10);
      if (kind === 0 || !one) {
        const first = known[0]!;
        await h.add(base, tableId, { [at(first)]: values[first]!(), ...(source === work.tasks ? { [at(work.status)]: options[0] } : {}) });
      } else if (kind === 1 && rows.length > 3) expect([200, 404]).toContain((await work.send('ada', 'POST', `${h.tableOf(base, tableId)}/records/delete`, { ids: [one.id] })).status);
      else {
        const field = known[roll(known.length)]!;
        // The sync can have taken the record away since it was read.
        const { status, code } = await work.send('ada', 'PATCH', `${h.tableOf(base, tableId)}/records`, { records: [{ id: one.id, fields: { [at(field)]: await values[field]!() } }] });
        if (status !== 200) expect(code).toBe('notFound');
      }
    };
    for (let nr = 0; nr < 70; nr += 1) {
      await edit(roll(2) === 0, nr);
      if (roll(6) === 0) await h.settled();
    }
    await h.settled();
    const matches = (row: Row): boolean => (row.fields[work.status] as { id: string } | null)?.id === options[0];
    for (const [pair, fits] of [[tasks, matches], [persons, () => true]] as const) {
      const { here, there } = await bothSides(h, pair, fits);
      expect(there.length).toBeGreaterThan(0);
      expect(here).toEqual(there);
    }
    const events = () => Number(work.db.prepare('SELECT max(seq) AS seq FROM events').get()?.['seq']);
    const before = events();
    for (const { copy } of [tasks, persons]) await work.must('ada', 'POST', `${h.syncsOf(clients)}/${copy.id}/compare`);
    await h.settled();
    expect(events()).toBe(before);
    for (const { copy } of [tasks, persons]) expect(await h.view(copy.id)).toMatchObject({ state: 'on', progress: null });
  }, 20_000);
});
