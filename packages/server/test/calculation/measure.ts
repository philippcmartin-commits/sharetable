import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { formula, ids, link, number, rollup, Base } from './base.ts';

/** Run with `node packages/server/test/calculation/measure.ts`. A table of 50,000 records with 10 formulas, linked to 500 others. */
const [items, groups] = [newId('table'), newId('table')];
const f = ids('name', 'group', 'a', 'b', 'gname', 'gitems', 'total', 'last');
const formulas = ids('f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9');
const texts = Object.values(formulas).map((id, index) => [id, formula(index % 2 ? `IF({${f.a}} > ${index}, UPPER({${f.name}}), {${f.group}} & "-")` : `ROUND({${f.a}} * ${index + 1} / ({${f.b}} + 1), 2)`)] as const);
const base = new Base({
  [items]: { [f.name]: ['text'], [f.group]: link(groups, f.gitems, 'from', true), [f.a]: number, [f.b]: number, ...Object.fromEntries(texts) },
  [groups]: { [f.gname]: ['text'], [f.gitems]: link(items, f.group, 'to'), [f.total]: rollup(f.gitems, formulas.f0, 'SUM(values)'), [f.last]: formula(`{${f.total}} & " in " & {${f.gname}}`) },
});
const time = <T>(what: string, work: () => T): T => { const start = performance.now(); const value = work(); console.log(`${what}: ${(performance.now() - start).toFixed(1)} ms`); return value; };
const groupIds = Array.from({ length: 500 }, (_, index) => base.add(groups, { [f.gname]: `Group ${index}` }));
base.db.exec('BEGIN');
const add = base.db.prepare("INSERT INTO records (id, table_id, number, cells, created_at, modified_at) VALUES (?, ?, ?, ?, '2026-12-25T10:00:00.000Z', '2026-12-25T10:00:00.000Z')");
const connect = base.db.prepare('INSERT INTO links VALUES (?, ?, ?, 1, ?)');
const all: Id<'record'>[] = [];
for (let index = 0; index < 50_000; index += 1) {
  const id = newId('record');
  all.push(id);
  add.run(id, items, index + 1, JSON.stringify({ [f.name]: `Item ${index}`, [f.a]: index % 100, [f.b]: index % 7 }));
  connect.run(f.group, id, groupIds[index % 500]!, index);
}
base.db.exec('COMMIT');
time('all 10 formulas for 50,000 records, saved', () => base.store.structure(base.id, () => ({ value: null, rewritten: [items] })));
time('read both tables again', () => base.records(items).length + base.records(groups).length);
time('edit one number (3 records change)', () => base.set(items, all[7]!, { [f.a]: 55 }));
time('edit it again', () => base.set(items, all[7]!, { [f.a]: 56 }));
time('rename a group with 100 items', () => base.set(groups, groupIds[3]!, { [f.gname]: 'Other' }));
time('check: everything from scratch', () => { if (base.wrongCells().length > 0) throw new Error('wrong cells'); });
