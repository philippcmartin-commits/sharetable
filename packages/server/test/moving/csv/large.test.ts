import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { lookAtCsv } from '../../../src/moving/csv/look.ts';
import { recordsOf } from '../../../src/moving/csv/read.ts';

const folder = mkdtempSync(join(tmpdir(), 'sharetable-csv-'));
afterAll(() => { rmSync(folder, { recursive: true, force: true }); });

it('200,000 lines are looked at in passing, while the server goes on', async () => {
  const path = join(folder, 'large.csv');
  writeFileSync(path, `No,Name,Amount,Day,State\n${Array.from({ length: 200_000 }, (_, at) => `${at},"Name, ${at}",${at}.25,2026-01-${String(at % 28 + 1).padStart(2, '0')},${['Open', 'Done'][at % 2]}`).join('\n')}\n`);
  let [longest, last] = [0, performance.now()];
  const timer = setInterval(() => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; }, 1);
  const look = await lookAtCsv(path, 'large.csv', {});
  clearInterval(timer);
  expect(look).toMatchObject({ rows: 200_000, columns: [{ type: 'number' }, { type: 'text' }, { type: 'number', precision: 2 }, { type: 'date' }, { type: 'singleSelect' }] });
  expect(look.names).toHaveLength(200_000);
  // Far more than a piece takes, because this computer can be busy with other tests.
  expect(longest).toBeLessThan(1000);
  let seen = 0;
  for await (const rows of recordsOf(path, look, true)) for (const { line, values } of rows) { seen += 1; if (line !== seen + 1 || values[1] !== `Name, ${seen - 1}`) throw new Error(`Row ${line} is another one`); }
  expect(seen).toBe(200_000);
});
