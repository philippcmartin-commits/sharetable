import { readdirSync, statSync } from 'node:fs';
import { constants } from 'node:os';
import { join } from 'node:path';
import type { RunView } from '@toastable/shared';
import { expect, it } from 'vitest';
import { script } from '../scripts/world.ts';
import { web } from '../scripts/web.ts';
import { office } from './office.ts';
import type { Office } from './office.ts';
import { readHeld } from '../readHeld.ts';

/* Whole automations with a script, in the real runner and through the API only. Data is invented. */

const begin = () => office({ scripts: { priority: constants.priority.PRIORITY_NORMAL } });
/** The newest run, when so many are over. */
async function finished(o: Office, count: number): Promise<RunView> {
  for (;;) {
    const runs = await o.runs();
    if (runs.length === count && runs.every(({ status }) => status !== 'queued' && status !== 'running')) return await o.run(runs[0]?.id ?? '');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

it('H cleaning up: every day at three, records with 1 in a formula are deleted, fifty at a time', async () => {
  const o = await begin();
  const old = (await o.must('ada', 'POST', `${o.inBase}/tables/${o.tasks}/fields`, { name: 'Old', type: 'formula', options: { formula: 'IF({Hours} > 10, 1, 0)' } })).id;
  for (let part = 0; part < 4; part += 1) await o.must('ada', 'POST', o.records(o.tasks), { records: Array.from({ length: 40 }, (_, nr) => ({ fields: { [o.name]: `${part}-${nr}`, [o.hours]: nr % 4 === 0 ? 5 : 20 } })) });
  await o.automation({ type: 'schedule', missed: 'runOnceLate', schedule: { every: 'days', step: 1, start: '2026-12-01T00:00:00.000Z', times: [{ hour: 3, minute: 0 }], timeZone: 'Europe/Berlin' } }, [script(`
    const table = base.getTable('Tasks');
    const query = await table.selectRecordsAsync({ fields: ['Old'] });
    let left = query.records.filter((record) => record.getCellValue('Old') === 1).map((record) => record.id);
    console.log(left.length + ' to delete');
    while (left.length > 0) {
      await table.deleteRecordsAsync(left.slice(0, 50));
      left = left.slice(50);
    }`)]);
  const at = async (time: string) => { o.clock.ms = Date.parse(time); await o.signIn('ada'); o.running.parts.automations.schedule(); };
  await at('2026-12-15T01:59:59.000Z');
  expect(await o.runs()).toEqual([]);
  await at('2026-12-15T02:00:01.000Z');
  expect(await finished(o, 1)).toMatchObject({ status: 'succeeded', steps: [{ console: '120 to delete' }] });
  expect(await o.column(o.tasks, old)).toEqual(Array(40).fill(0));
  // Deleted records are in the trash and can come back.
  expect(o.db.prepare('SELECT count(*) AS many FROM records WHERE table_id = ? AND deleted_at IS NOT NULL').get(o.tasks)?.['many']).toBe(120);
  await at('2026-12-16T02:00:01.000Z');
  expect(await finished(o, 2)).toMatchObject({ status: 'succeeded', steps: [{ console: '0 to delete' }] });
});

it('I a script with a secret and fetch: only the allowed server, the secret in no log, and nothing hostile gets through', async () => {
  const o = await begin();
  const SECRET = 'invented-Key-48213-xyz';
  await o.must('ada', 'PATCH', '/settings', { scriptSeconds: 3, scriptMemoryMb: 128 });
  const [open, closed] = [await web(({ headers }, response) => { response.setHeader('x-echo', String(headers.authorization)); response.end(JSON.stringify({ you: headers.authorization })); }), await web((_, response) => { response.end('no'); })];
  await o.must('ada', 'POST', `${o.inBase}/secrets`, { name: 'KEY', value: SECRET });
  await o.must('ada', 'PUT', `${o.inBase}/allowed-addresses`, { addresses: [{ host: '127.0.0.1', port: open.port }] });
  const trigger = { type: 'recordCreated', tableId: o.tasks } as const;

  const good = await o.automation(trigger, [script(`
    const key = input.secret('KEY');
    const response = await fetch('${open.url}/orders?key=' + key, { headers: { Authorization: 'Bearer ' + key } });
    const answer = await response.json();
    console.log(answer, response.headers.get('x-echo'), btoa(key), encodeURIComponent(key));
    console.error(new Error('With ' + key).message);
    output.set('answer', answer);
    await base.getTable('Log').createRecordAsync({ Entry: 'Status ' + response.status });`, { secretNames: ['KEY'] })]);
  await o.add(o.tasks, { [o.name]: 'One' });
  const run = await finished(o, 1);
  expect(run.status).toBe('succeeded');
  expect(open.seen).toMatchObject([{ headers: { authorization: `Bearer ${SECRET}` } }]);
  expect(await o.column(o.log, o.entry)).toEqual(['Status 200']);
  await o.must('ada', 'PATCH', `${o.all}/${good}`, { draft: { trigger, steps: [script(`throw new Error('Failed with ' + input.secret('KEY'));`, { secretNames: ['KEY'] })] } });
  await o.must('ada', 'POST', `${o.all}/${good}/publish`, { andSwitchOn: true });
  await o.add(o.tasks, { [o.name]: 'Two' });
  expect((await finished(o, 2)).steps[0]?.error).toContain('Failed with [secret KEY]');

  const hostile: [string, RegExp][] = [
    ['for (;;);', /took longer than 3 seconds/], ['const all = []; for (;;) all.push(new Array(100_000).fill(Math.random()));', /memory/i],
    [`require('fs').readFileSync('C:/Windows/win.ini');`, /require/], [`await fetch('${closed.url}/');`, /this computer/], [`await fetch('${o.running.url}/api/v1/session');`, /this computer/],
  ];
  for (const [nr, [code, reason]] of hostile.entries()) {
    await o.must('ada', 'PATCH', `${o.all}/${good}`, { draft: { trigger, steps: [script(code)] } });
    await o.must('ada', 'POST', `${o.all}/${good}/publish`, { andSwitchOn: true });
    await o.add(o.tasks, { [o.name]: `Hostile ${nr}` });
    const { status, steps } = await finished(o, 3 + nr);
    expect([status, steps[0]?.error]).toEqual(['failed', expect.stringMatching(reason)]);
    // The server goes on, for people and for the next script.
    expect(await o.column(o.log, o.entry)).toEqual(['Status 200']);
  }
  expect(closed.connections()).toBe(0);

  const answers = JSON.stringify([await Promise.all((await o.runs()).map(({ id }) => o.run(id))), await o.must('ada', 'GET', '/audit'), await o.must('ada', 'GET', '/me/inbox')]);
  const files = (await Promise.all(readdirSync(o.folder, { recursive: true }).map((name) => join(o.folder, String(name))).filter((path) => statSync(path).isFile() && !path.endsWith('lock')).map(readHeld))).map((file) => file.toString('latin1')).join('\n');
  for (const form of [SECRET, btoa(SECRET), encodeURIComponent(SECRET)]) { expect(answers).not.toContain(form); expect(files).not.toContain(form); }
}, 60_000);
