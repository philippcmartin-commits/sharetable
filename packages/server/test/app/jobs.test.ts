import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { clockRounds, hourly, untilNextTick } from '../../src/app/jobs.ts';
import { openLog } from '../../src/app/logFile.ts';
import { repeat } from '../../src/app/repeat.ts';
import { ADMIN, dataFolder, firstAdmin, startIn } from './client.ts';

const DAY = 86_400_000;
const failed = (job: string, error: unknown) => { throw new Error(`${job}: ${String(error)}`); };

async function site() {
  // 23:58 in Berlin.
  const clock = { ms: Date.parse('2026-12-25T22:58:00.000Z') };
  const running = await startIn(dataFolder(), { clock: () => clock.ms });
  const admin = await firstAdmin(running);
  const table = (await admin.ada.send('POST', `/bases/${admin.baseId}/tables`, { name: 'Tasks', fields: [
    { name: 'Name', type: 'text', options: {} }, { name: 'Today', type: 'formula', options: { formula: "DATETIME_FORMAT(TODAY(), 'YYYY-MM-DD')", timeZone: 'Europe/Berlin' } },
  ] })).body;
  const records = `/bases/${admin.baseId}/tables/${table.id}/records`;
  await admin.ada.send('POST', records, { records: [{ fields: { Name: 'One' } }, { fields: { Name: 'Two' } }] });
  const query = async () => JSON.stringify((await admin.ada.send('POST', `${records}/query`, {})).body.records.map((one: { fields: unknown }) => one.fields));
  return { ...admin, running, clock, records, query };
}

it('TODAY() changes at midnight of its time zone, also after the server was off', async () => {
  const s = await site();
  const round = clockRounds(s.running.parts, failed);
  await round();
  expect(await s.query()).toContain('2026-12-25');
  s.clock.ms += untilNextTick(s.clock.ms);
  expect(new Date(s.clock.ms).toISOString()).toBe('2026-12-25T23:00:00.050Z');
  await round();
  expect(await s.query()).toContain('2026-12-26');
  expect(await s.query()).not.toContain('2026-12-25');
  s.clock.ms += 3 * DAY;
  await clockRounds(s.running.parts, failed)();
  await s.ada.send('POST', '/session', { email: ADMIN.email, password: ADMIN.password });
  expect(await s.query()).toContain('2026-12-29');
});
it('someone gets another name: formulas follow in the next round, also when the server stopped in between', async () => {
  const s = await site();
  const table = s.records.replace('/records', '');
  const field = async (name: string, type: string, options: object) => (await s.ada.send('POST', `${table}/fields`, { name, type, options })).body.id as string;
  const lead = await field('Lead', 'singleUser', {});
  await field('Label', 'formula', { formula: `CONCATENATE("Lead: ", {${lead}})` });
  const me = (await s.ada.send('GET', '/session')).body.user.id;
  await s.ada.send('POST', s.records, { records: [{ fields: { [lead]: me } }] });
  const round = clockRounds(s.running.parts, failed);
  await round();
  expect(await s.query()).toContain('Lead: Ada');
  for (const [name, next] of [['Grace', round], ['Edsger', clockRounds(s.running.parts, failed)]] as const) {
    expect((await s.ada.send('PATCH', `/users/${me}`, { name })).status).toBe(200);
    await next();
    expect(await s.query()).toContain(`Lead: ${name}`);
  }
});
it('what is over is removed for good, what is not stays', async () => {
  const s = await site();
  const { db } = s.running.parts.store;
  const count = (table: string) => Number(db.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.['n']);
  const [one] = (await s.ada.send('POST', `${s.records}/query`, {})).body.records;
  await s.ada.send('POST', `${s.records}/delete`, { ids: [one.id] });
  s.clock.ms += 29 * DAY;
  await hourly(s.running.parts, failed);
  expect([count('records'), count('events')]).toEqual([2, 3]);
  s.clock.ms += 2 * DAY;
  await hourly(s.running.parts, failed);
  expect([count('records'), count('events')]).toEqual([1, 1]); // A record that is gone for good takes its history along.
  s.clock.ms += 340 * DAY;
  await hourly(s.running.parts, failed);
  expect([count('records'), count('events'), count('sessions')]).toEqual([1, 0, 0]);
});
it('history that an automation has not read yet stays', async () => {
  const s = await site();
  const { db } = s.running.parts.store;
  const { seq } = db.prepare('SELECT max(seq) AS seq FROM events').get() as { seq: number };
  db.prepare("UPDATE events SET after = '{}' WHERE seq = ?").run(seq);
  s.clock.ms += 400 * DAY;
  await hourly(s.running.parts, failed);
  expect(db.prepare('SELECT seq FROM events').all()).toEqual([{ seq }]);
});
it('one job that fails is reported and does not stop the others', async () => {
  const s = await site();
  const { parts } = s.running;
  s.clock.ms += 400 * DAY;
  parts.store.db.exec('DROP TABLE idempotency_keys');
  const reported: string[] = [];
  await hourly(parts, (job) => { reported.push(job); });
  expect(reported).toEqual(['idempotencyKeys']);
  expect(parts.store.db.prepare('SELECT count(*) AS n FROM events').get()?.['n']).toBe(0);
});
it('rounds never overlap, go on after an error, and stop waits for the last one', async () => {
  let [running, most, rounds, errors] = [0, 0, 0, 0];
  const repeating = repeat(() => 1, async () => {
    most = Math.max(most, ++running);
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    running--;
    if (++rounds % 2 === 0) throw new Error('Every second one');
  }, () => { errors++; });
  await new Promise((resolve) => { setTimeout(resolve, 100); });
  await repeating.stop();
  const atEnd = rounds;
  expect([running, most]).toEqual([0, 1]);
  expect(errors).toBe(Math.floor(rounds / 2));
  expect(errors).toBeGreaterThan(0);
  await new Promise((resolve) => { setTimeout(resolve, 30); });
  expect(rounds).toBe(atEnd);
});
it('stopping in the middle of a round waits for it, and none follows', async () => {
  let [begun, over] = [0, 0];
  const repeating = repeat(() => 1, async () => { begun++; await new Promise((resolve) => { setTimeout(resolve, 30); }); over++; }, () => {}, 0);
  while (begun === 0) await new Promise((resolve) => { setTimeout(resolve, 1); });
  await repeating.stop();
  expect([begun, over]).toEqual([1, 1]);
  await new Promise((resolve) => { setTimeout(resolve, 60); });
  expect(begun).toBe(1);
});
it('the log starts a new file when one is full and keeps five', () => {
  const folder = join(dataFolder(), 'logs');
  for (let round = 0; round < 12; round++) {
    const log = openLog(folder, 100);
    log.write({ round, text: 'x'.repeat(60) });
    log.close();
  }
  expect(readdirSync(folder).sort()).toEqual(['server.1.log', 'server.2.log', 'server.3.log', 'server.4.log', 'server.log']);
  expect(['server.log', 'server.1.log', 'server.4.log'].map((name) => JSON.parse(readFileSync(join(folder, name), 'utf8')).round)).toEqual([11, 10, 7]);
});
