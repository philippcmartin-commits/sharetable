import { execFileSync } from 'node:child_process';
import type { ScriptRecord } from '../../shared/src/index.ts';
import { id, startWith } from './support/data.ts';
import { endRunners, startRunner } from './support/server.ts';

/** The numbers in the README: `node packages/script-runner/test/measure.ts`. Not a test, because they depend on the computer. */
const memoryMb = (pid: number): string => {
  if (process.platform !== 'win32') return `${(Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)])) / 1024).toFixed(0)} MB`;
  const bytes = execFileSync('powershell', ['-NoProfile', '-Command', `$p = Get-Process -Id ${pid}; "$($p.WorkingSet64) $($p.PrivateMemorySize64)"`], { encoding: 'utf8' });
  const [all, own] = bytes.trim().split(' ').map((text) => `${(Number(text) / 1024 / 1024).toFixed(0)} MB`);
  return `${all}, private ${own}`;
};

const times: number[] = [];
for (let round = 0; round < 8; round += 1) {
  const started = performance.now();
  const runner = startRunner(512);
  await runner.ready;
  times.push(performance.now() - started);
  if (round === 0) console.log('memory of a waiting runner:', memoryMb(runner.child.pid ?? 0));
  runner.child.kill();
}
console.log('from spawn to ready:', times.map((ms) => `${ms.toFixed(0)} ms`).join(', '));

const FIELDS = Array.from({ length: 10 }, (_, at) => `F${at}`);
const records = Array.from({ length: 50_000 }, (_, at) => ({
  id: `rec${String(at).padStart(14, '0')}`, name: `Record ${at}`, strings: {},
  cells: Object.fromEntries(FIELDS.map((name, column) => [id('fld', name), column % 3 === 0 ? at * column : column % 3 === 1 ? `Some text ${at}` : { id: id('sel', 'Open'), name: 'Open', color: 'blue' }])),
})) as unknown as ScriptRecord[];
const start = startWith(`
  const table = base.tables[0];
  let from = Date.now();
  const query = await table.selectRecordsAsync();
  console.log('50,000 records with 10 fields, read: ' + (Date.now() - from) + ' ms');
  from = Date.now();
  let found = 0;
  for (const record of query.records) for (const field of table.fields) if (record.getCellValue(field.name) !== null) found += 1;
  console.log(found + ' cells looked at: ' + (Date.now() - from) + ' ms');
  await new Promise((resolve) => setTimeout(resolve, 3000));
  console.log(query.records.length);`);
start.limits.memoryMb = 512;
start.base.tables[0]!.fields = FIELDS.map((name) => ({ id: id('fld', name) as `fld${string}`, name, description: '', type: 'text', options: {} }));
const runner = startRunner(512);
await runner.ready;
runner.onMessage((message) => {
  if (message.type === 'log') console.log(message.text);
  if (message.type === 'log' && message.text.includes('looked at')) console.log('memory with them:', memoryMb(runner.child.pid ?? 0));
  if (message.type === 'done') console.log(message.error ?? 'done');
  if (message.type !== 'call') return;
  for (let at = 0; at < records.length; at += 1000) runner.send({ type: 'part', call: message.call, records: records.slice(at, at + 1000) });
  runner.send({ type: 'answer', call: message.call, ok: true, answer: null });
});
runner.send({ type: 'start', start });
await runner.ended;
endRunners();
