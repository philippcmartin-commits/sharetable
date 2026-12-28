import { readFileSync } from 'node:fs';
import { constants } from 'node:os';
import { join } from 'node:path';
import { newId } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { waitingBase } from '../../src/data/automations/waiting.ts';
import { office } from '../automationApi/office.ts';
import type { Office } from '../automationApi/office.ts';
import { pause, script, standIn, until } from './world.ts';

// Scripts in a whole server, used from outside.
const scripts = { command: () => standIn(), priority: constants.priority.PRIORITY_NORMAL };
async function finished(o: Office): Promise<void> {
  const waits = o.db.prepare("SELECT 1 FROM runs WHERE status IN ('queued', 'running')");
  for (const end = performance.now() + 15_000; waitingBase(o.db) !== null || waits.get() !== undefined; await pause(10)) if (performance.now() > end) throw new Error('It never ends');
}
const begun = async (o: Office, words: string): Promise<void> => {
  for (const end = performance.now() + 10_000; (await o.runs()).length === 0 || (await o.run((await o.runs())[0]!.id)).steps[0]?.console !== words; await pause(20)) if (performance.now() > end) throw new Error('It never began');
};

it('a script writes, its automation doesn\'t start itself by it, and settings count from the next script on', async () => {
  const folder: { is?: string } = {};
  const command = () => { const one = standIn(); return { ...one, env: { ...one.env, PIDS: join(folder.is ?? '', 'pids') } }; };
  const o = await office({ scripts: { ...scripts, command } });
  folder.is = o.folder;
  const code = `log("limits " + start.limits.seconds + " " + start.limits.memoryMb + " " + start.limits.fetches); await call("createRecords", { tableId: "${o.log}", records: [{ "${o.entry}": "from the script" }] });`;
  await o.automation({ type: 'recordCreated', tableId: o.tasks }, [script(code)]);
  const consoles = async () => Promise.all((await o.runs()).map(async ({ id }) => { const { status, steps } = await o.run(id); return [status, steps[0]?.console, steps[0]?.error]; }));
  await o.add(o.tasks, { [o.name]: 'One' });
  await finished(o);
  expect(await consoles()).toEqual([['succeeded', 'limits 180 512 50', null]]);
  await o.must('ada', 'PATCH', '/settings', { scriptSeconds: 7, scriptMemoryMb: 256, scriptFetches: 3 });
  await o.add(o.tasks, { [o.name]: 'Two' });
  await finished(o);
  expect(await consoles()).toContainEqual(['succeeded', 'limits 7 256 3', null]);
  expect(await o.column(o.log, o.entry)).toEqual(['from the script', 'from the script']);
  // One runner waits for the next script, until the server stops.
  const alive = () => readFileSync(join(o.folder, 'pids'), 'utf8').trim().split('\n').filter((pid) => { try { return process.kill(Number(pid), 0); } catch { return false; } });
  await until(() => alive().length === 1);
  await o.running.stop();
  expect(alive()).toEqual([]);
});
it('a server that stops ends a running script, and after the restart it is interrupted, not repeated, and the Owner is told', async () => {
  const o = await office({ scripts });
  const code = `await call("createRecords", { tableId: "${o.log}", records: [{ "${o.entry}": "once" }] }); log("written"); for (;;) await sleep(20);`;
  await o.automation({ type: 'recordCreated', tableId: o.tasks }, [script(code)]);
  await o.add(o.tasks, { [o.name]: 'One' });
  await begun(o, 'written');
  const begin = performance.now();
  await o.restart();
  expect(performance.now() - begin).toBeLessThan(5000);
  await finished(o);
  const [run] = await o.runs();
  expect(await o.run(run!.id)).toMatchObject({ status: 'interrupted', steps: [{ status: 'interrupted', console: 'written' }] });
  await pause(300);
  expect(await o.column(o.log, o.entry)).toEqual(['once']);
  expect((await o.must('ada', 'GET', '/me/inbox')).alerts).toMatchObject([{ runId: run!.id, unread: true }]);
});
it('a script changes no table of another base, whatever ID it has', async () => {
  const o = await office({ scripts });
  const other = (await o.must('ada', 'POST', `/workspaces/${o.workspaceId}/bases`, { name: 'Other', timeZone: 'UTC' })).id;
  const { id } = await o.must('ada', 'POST', `/bases/${other}/tables`, { name: 'Private', fields: [{ name: 'Name', type: 'text', options: {} }] });
  const field = o.db.prepare('SELECT id FROM fields WHERE table_id = ?').get(id)?.['id'];
  const record = await o.must('ada', 'POST', `/bases/${other}/tables/${id}/records`, { records: [{ fields: { [String(field)]: 'Hidden' } }] });
  const asks = [
    `call("selectRecords", { tableId: "${id}", fieldIds: [] })`, `call("deleteRecords", { tableId: "${id}", recordIds: ["${record.records[0].id}"] })`, `call("createRecords", { tableId: "${id}", records: [{}] })`,
    `call("updateRecords", { tableId: "${o.tasks}", records: [{ id: "${record.records[0].id}", fields: {} }] })`, `call("deleteRecords", { tableId: "${o.tasks}", recordIds: ["${newId('record')}"] })`,
    `call("deleteRecords", { tableId: "${o.tasks}", recordIds: ["${record.records[0].id}"] })`,
  ];
  await o.automation({ type: 'recordCreated', tableId: o.tasks }, [script(asks.map((ask) => `await ${ask}.then(() => log("done"), (error) => log(error.message));`).join('\n'))]);
  await o.add(o.tasks, { [o.name]: 'One' });
  await finished(o);
  const [run] = await o.runs();
  const lines = (await o.run(run!.id)).steps[0]?.console?.split('\n') ?? [];
  expect(lines).toHaveLength(6);
  expect(lines.slice(0, 3)).toEqual(Array(3).fill('This table does not exist.'));
  // A record of another base and one that never was: the same words.
  expect(lines[5]).toBe(lines[4]);
  expect(lines).not.toContain('done');
  expect(o.db.prepare('SELECT count(*) AS n FROM records WHERE table_id = ? AND deleted_at IS NULL').get(id)).toEqual({ n: 1 });
});
