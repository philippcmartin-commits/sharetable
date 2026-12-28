import { constants } from 'node:os';
import { expect, it } from 'vitest';
import { office } from '../automationApi/office.ts';
import { pause, script } from '../scripts/world.ts';

const long = Array.from({ length: 3 }, (_, nr) => `${'a'.repeat(4990 + nr)}b${'a'.repeat(4990)}`);
/** What this thread has computed, in ms. Unlike a clock it doesn't count the time that other programs take from it. */
const worked = (): number => { const { user, system } = process.threadCpuUsage(); return (user + system) / 1000; };
/** Each stands in about ten codings, and all of them begin alike. */
const alike = Array.from({ length: 50 }, (_, nr) => `aaaaaaaa"<>&%/?ü ${nr}`);
it.each([
  ['long secrets', long, 'output.set("x", "a".repeat(900_000));'],
  ['many that begin alike, a list', alike, 'output.set("x", Array.from({ length: 36 }, () => "a".repeat(25_000)));'],
  ['many that begin alike, one output after the other', alike, 'for (let nr = 0; nr < 1500; nr += 1) output.set("x", "a".repeat(9_000));'],
  ['many that begin alike, in the console', alike, 'for (let nr = 0; nr < 1500; nr += 1) console.log("a".repeat(9_000));'],
])('secrets and texts that take long to compare do not keep the server busy for others: %s', async (_, values, code) => {
  const o = await office({ scripts: { priority: constants.priority.PRIORITY_NORMAL } });
  await o.person('eve', 'editor', { builds: true, scripts: true });
  await o.person('ben', 'viewer');
  const names = values.map((_value, nr) => `K${nr}`);
  for (const [nr, name] of names.entries()) await o.must('eve', 'POST', `${o.inBase}/secrets`, { name, value: values[nr] });
  const { id } = await o.must('eve', 'POST', o.all, { name: 'E', draft: { trigger: { type: 'recordCreated', tableId: o.tasks }, steps: [script(code, { secretNames: names })] } });
  await o.must('eve', 'POST', `${o.all}/${id}/publish`, { andSwitchOn: true });
  await o.add(o.tasks, { [o.name]: 'One' }, 'eve');
  let [longest, isOver] = [0, false];
  // From the end of one answer to the end of the next: the server shares this thread, so its silence can fall into the pause as well.
  const ben = (async () => { for (let last = worked(); !isOver;) { await o.must('ben', 'GET', '/session'); const now = worked(); longest = Math.max(longest, now - last); last = now; await pause(5); } })();
  for (;;) {
    const [run] = await o.runs();
    if (run && run.status !== 'queued' && run.status !== 'running') { break; }
    await pause(50);
  }
  isOver = true;
  await ben;
  expect(longest).toBeLessThan(3000);
}, 60_000);
