import { expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { AppError } from '@sharetable/shared';
import { createRecords, deleteRecords, restoreRecords, updateRecords, upsertRecords } from '../../src/data/records/write.ts';
import { addAutomation, c, eventsAfter, everything, fromDatabase, gate, options, p, t, tables, users, where, world } from './fixture.ts';
import type { World } from './fixture.ts';

type Rec = Id<'record'>;
const { projects, tasks, contracts } = tables;

/** Same numbers for the same seed, so a failure can be repeated. */
function dice(seed: number) {
  let state = seed;
  const next = (max: number): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor((state / 2 ** 32) * max); };
  const pick = <T>(list: readonly T[]): T | undefined => list[next(list.length)];
  const some = <T>(list: readonly T[], max: number): T[] => [...new Set(Array.from({ length: next(max + 1) }, () => pick(list)).filter((item) => item !== undefined))];
  return { next, pick, some };
}

function play(w: World, seed: number, steps: number) {
  const { next, pick, some } = dice(seed);
  const alive = new Map<Id<'table'>, Rec[]>([[projects, []], [tasks, []], [contracts, []]]);
  const trashed = new Map<Id<'table'>, Rec[]>([[projects, []], [tasks, []], [contracts, []]]);
  const of = (tableId: Id<'table'>) => alive.get(tableId) ?? [];
  const word = () => pick(['Paint', 'Dig', 'House', 'secret', 'Ünï "x"', null]);
  const fields = (tableId: Id<'table'>): Record<string, unknown> => {
    const all: Record<string, () => unknown> = tableId === projects
      ? { [p.name]: word, [p.budget]: () => pick([0, 1.1, -5, 1e21, null]), [p.status]: () => pick([options.open, options.done, null]), [p.team]: () => some([users.ada, users.ben], 2), [p.tasks]: () => some(of(tasks), 5), [p.contract]: () => some(of(contracts), 1) }
      : tableId === tasks ? { [t.title]: word, [t.notes]: word, [t.project]: () => some(of(projects), 1), [t.blocks]: () => some(of(tasks), 4), [t.blockedBy]: () => some(of(tasks), 4), [t.mentions]: () => some(of(projects), 3) }
        : { [c.title]: word, [c.project]: () => some(of(projects), 1) };
    return Object.fromEntries(some(Object.keys(all), 3).map((id) => [id, all[id]?.()]));
  };
  const ben = gate({ userId: users.ben, rows: { [projects]: [where(p.name, 'doesNotContain', 'secret')], [tasks]: [where(t.title, 'doesNotContain', 'secret')] } });
  let refused = 0;
  for (let step = 0; step < steps; step += 1) {
    const tableId = pick([projects, tasks, contracts]) ?? projects;
    const who = next(4) === 0 ? ben : w.all;
    w.clock.ms += next(2000);
    const one = pick(of(tableId));
    const kind = next(10);
    try {
      if (kind < 3 || !one) {
        const records = Array.from({ length: 1 + next(3) }, () => ({ fields: fields(tableId) }));
        of(tableId).push(...createRecords(w.store, who, { tableId, records }).records.map((record) => record.id));
      } else if (kind < 7) updateRecords(w.store, who, { tableId, records: some(of(tableId), 3).map((id) => ({ id, fields: fields(tableId) })) });
      else if (kind === 7) {
        of(projects).push(...upsertRecords(w.store, who, { tableId: projects, matchBy: [p.name], records: [{ fields: { ...fields(projects), [p.name]: `Key ${next(4)}` } }] }).created);
      } else if (kind === 8) {
        const ids = [...new Set([one, ...some(of(tableId), 2)])];
        deleteRecords(w.store, who, { tableId, ids });
        alive.set(tableId, of(tableId).filter((id) => !ids.includes(id)));
        trashed.get(tableId)?.push(...ids);
      } else {
        const ids = some(trashed.get(tableId) ?? [], 3);
        restoreRecords(w.store, who, { tableId, ids });
        trashed.set(tableId, (trashed.get(tableId) ?? []).filter((id) => !ids.includes(id)));
        of(tableId).push(...ids);
      }
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      refused += 1;
    }
    if (step % 20 === 0) expect(everything(w.store.memory), `seed ${seed}, step ${step}`).toEqual(fromDatabase(w.db));
  }
  return { alive, refused };
}

it.each([1, 2, 3])('hundreds of random writes leave the memory as the database is (seed %i)', (seed) => {
  // Seed 3 keeps almost nothing in memory, so tables are read again all the time.
  const w = world({ maxRecordsInMemory: seed === 3 ? 5 : 1_000_000 });
  if (seed === 2) addAutomation(w.db, tasks);
  const { alive, refused } = play(w, seed, 400);
  expect(refused).toBeLessThan(100);
  expect(refused).toBeGreaterThan(5);
  const state = everything(w.store.memory);
  expect(state).toEqual(fromDatabase(w.db));
  expect(state.map((table) => Object.keys(table).length)).toEqual([projects, tasks, contracts].map((id) => alive.get(id)?.length));

  // Both sides of every link agree, "single" fields hold one, and computed cells are right.
  const [houses = {}, jobs = {}, papers = {}] = state;
  const list = (cell: unknown) => (cell ?? []) as Rec[];
  const pairs = (table: typeof houses, field: Id<'field'>, turn = false) => Object.values(table).flatMap((record) => list(record.cells[field]).map((id) => (turn ? `${id} ${record.id}` : `${record.id} ${id}`))).sort();
  expect(pairs(jobs, t.project)).toEqual(pairs(houses, p.tasks, true));
  expect(pairs(jobs, t.blocks)).toEqual(pairs(jobs, t.blockedBy, true));
  expect(pairs(houses, p.contract)).toEqual(pairs(papers, c.project, true));
  expect(pairs(jobs, t.project).length).toBeGreaterThan(0);
  for (const record of [...Object.values(jobs).map((job) => job.cells[t.project]), ...Object.values(houses).map((house) => house.cells[p.contract]), ...Object.values(papers).map((paper) => paper.cells[c.project])]) expect(list(record).length).toBeLessThan(2);
  for (const house of Object.values(houses)) expect(house.cells[p.count]).toBe(list(house.cells[p.tasks]).length);
  for (const job of Object.values(jobs)) {
    const [house] = list(job.cells[t.project]);
    expect(job.cells[t.label]).toBe(`${String(job.cells[t.title] ?? '')} @ ${house ? String(houses[house]?.cells[p.name] ?? '?') : ''}`);
  }

  // The events tell the whole story: revisions without gaps, and played back they give the cells of each record.
  const played = new Map<string, { revision: number; cells: Record<string, unknown> }>();
  for (const event of eventsAfter(w.db)) {
    const record = played.get(event.id) ?? { revision: 0, cells: {} };
    expect(event.revision).toBe(event.kind === 'linkedNameChanged' ? record.revision : record.revision + 1);
    for (const [field, change] of Object.entries(event.changes)) {
      if ('to' in change) record.cells[field] = change.to;
      else if ('added' in change) record.cells[field] = [...((record.cells[field] ?? []) as Id<'record'>[]).filter((id) => !change.removed.includes(id)), ...change.added];
    }
    played.set(event.id, { revision: event.revision, cells: record.cells });
  }
  const linkFields = new Set<string>([p.tasks, p.contract, t.project, t.blocks, t.blockedBy, t.mentions, c.project]);
  for (const table of state) {
    for (const record of Object.values(table)) {
      const story = played.get(record.id);
      expect(story?.revision).toBe(record.revision);
      for (const [field, cell] of Object.entries(record.cells)) if (!linkFields.has(field)) expect(story?.cells[field]).toEqual(cell);
    }
  }
});
