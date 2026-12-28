import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { office } from '../automationApi/office.ts';
import { restoreFrom } from './original.ts';
import { folder } from './shelves.ts';

it('while ten people write: the copy is one moment, with no half save in it, and nobody waits long', async () => {
  const o = await office();
  const target = folder();
  const add = o.db.prepare("INSERT INTO records (id, table_id, number, cells, computed, created_at, modified_at) VALUES (?, ?, ?, ?, '{}', 't', 't')");
  o.db.exec('BEGIN');
  for (let number = 1; number <= 30_000; number++) add.run(`rec${String(number).padStart(14, '0')}`, o.log, number, JSON.stringify({ [o.entry]: 'A line that is as long as lines are '.repeat(4) }));
  o.db.exec('COMMIT');
  const pairs = await Promise.all(Array.from({ length: 10 }, async () => [await o.add(o.tasks, { [o.hours]: 0 }), await o.add(o.tasks, { [o.hours]: 0 })]));
  await o.must('ada', 'PATCH', '/backups', { folders: [target] });

  const waits: number[] = [];
  let isOver = false;
  /** Both records of a pair get the same number in one save. */
  const person = async (pair: string[]): Promise<number> => {
    let count = 0;
    while (!isOver) {
      count++;
      const began = performance.now();
      await o.must('ada', 'PATCH', o.records(o.tasks), { records: pair.map((id) => ({ id, fields: { [o.hours]: count } })) });
      waits.push(performance.now() - began);
    }
    return count;
  };
  const writing = Promise.all(pairs.map(person));
  await o.running.parts.backups.round();
  isOver = true;
  const counts = await writing;
  expect((await o.must('ada', 'GET', '/backups')).folders).toMatchObject([{ copies: 1, problem: null }]);

  const { data, error } = await restoreFrom(target, ['']);
  expect(error).toBeNull();
  const copy = new DatabaseSync(join(data, 'sharetable.db'), { readOnly: true });
  const hours = (id: string | undefined): number => JSON.parse(String(copy.prepare('SELECT cells FROM records WHERE id = ?').get(id ?? '')?.['cells']))[o.hours];
  const found = pairs.map(([one, other]) => [hours(one), hours(other)]);
  copy.close();
  for (const [one, other] of found) expect(one).toBe(other);
  // It was in the middle of the writing, and not before or after it.
  expect(Math.max(...found.flat())).toBeLessThan(Math.max(...counts));
  waits.sort((a, b) => a - b);
  // Generous, because other tests run beside this one. The numbers of a quiet computer come from `measure.ts`.
  expect(waits[Math.floor(waits.length * 0.95)]).toBeLessThan(process.env['CI'] ? 1500 : 250);
  expect(waits.at(-1)).toBeLessThan(process.env['CI'] ? 5000 : 2000);
});
