import { expect, it } from 'vitest';
import type { FieldId, RecordId, TableId } from './base.ts';
import { T, c, option, p, studio, t } from './studio.ts';

/** Repeatable, so that a failure can be looked at. */
function dice(seed: number) {
  let state = seed;
  return (max: number): number => { state = (state * 1_103_515_245 + 12_345) % 2_147_483_648; return Math.floor((state / 2_147_483_648) * max); };
}

it.each([1, 2, 3, 4, 5, 6, 7, 8])('gives what a complete calculation gives, whatever happens (%i)', (seed) => {
  const next = dice(seed);
  const base = studio();
  const alive: Record<TableId, RecordId[]> = { [T.clients]: [], [T.projects]: [], [T.tasks]: [] };
  const trash: Record<TableId, RecordId[]> = { [T.clients]: [], [T.projects]: [], [T.tasks]: [] };
  const some = (tableId: TableId, max: number): RecordId[] => [...new Set(Array.from({ length: next(max + 1) }, () => alive[tableId]![next(alive[tableId]!.length)]).filter((id) => id !== undefined))];
  const makers: Record<TableId, Record<FieldId, () => unknown>> = {
    [T.clients]: { [c.name]: () => `C${next(5)}`, [c.projects]: () => some(T.projects, 3) },
    [T.projects]: { [p.name]: () => (next(4) ? `P${next(5)}` : null), [p.client]: () => some(T.clients, 1), [p.rate]: () => next(4), [p.tasks]: () => some(T.tasks, 4) },
    [T.tasks]: {
      [t.name]: () => `T${next(5)}`, [t.project]: () => some(T.projects, 1), [t.hours]: () => (next(4) ? next(9) : null), [t.status]: () => [option.open, option.done, null][next(3)],
      [t.done]: () => next(2) === 1, [t.waitsFor]: () => some(T.tasks, 3), [t.blocks]: () => some(T.tasks, 2),
    },
  };
  for (let round = 0; round < 120; round += 1) {
    const tableId = Object.values(T)[next(3)]!;
    const fields = Object.fromEntries(Object.entries(makers[tableId]!).filter(() => next(2) === 0).map(([id, make]) => [id, make()]));
    const id = alive[tableId]![next(alive[tableId]!.length)];
    const what = next(10);
    base.clock.ms += 1000;
    if (what < 4 || !id) alive[tableId]!.push(base.add(tableId, fields));
    else if (what < 8) { if (Object.keys(fields).length > 0) base.set(tableId, id, fields); }
    else if (what === 8) { base.remove(tableId, id); alive[tableId] = alive[tableId]!.filter((one) => one !== id); trash[tableId]!.push(id); }
    else { const back = trash[tableId]!.pop(); if (back) { base.restore(tableId, back); alive[tableId]!.push(back); } }
    if (round % 10 === 9) expect(base.wrongCells()).toEqual([]);
  }
  // Not only the same as our own complete calculation: the plain sums, added up here.
  const tasks = base.records(T.tasks);
  for (const project of base.records(T.projects)) {
    const own = tasks.filter((task) => ((task.cells[t.project] ?? []) as string[]).includes(project.id));
    expect(project.cells[p.hours]).toBe(own.reduce((sum, task) => sum + Number(task.cells[t.hours] ?? 0), 0));
    expect(project.cells[p.openCount]).toBe(own.filter((task) => task.cells[t.status] === option.open).length);
  }
});
