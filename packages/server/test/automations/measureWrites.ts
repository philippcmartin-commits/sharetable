/**
 * Not a test. What automations cost a write that has nothing to do with them, in a whole server with a real file:
 * node packages/server/test/automations/measureWrites.ts
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { start } from '../../src/app/start.ts';
import { createRecords, updateRecords } from '../../src/data/records/write.ts';

const folder = mkdtempSync(join(tmpdir(), 'sharetable-measure-'));
const running = await start({ data: folder, port: 0 });
const { store, accounts } = running.parts;
const { db } = store;
const user = newId('user');
accounts.data.users.add({ id: user, email: 'ada@example.com', name: 'Ada', passwordHash: 'x', createdAt: '2026-12-01T00:00:00.000Z' });
const [workspace, base, table, field] = [newId('workspace'), newId('base'), newId('table'), newId('field')] as const;
const at = '2026-12-01T00:00:00.000Z';
db.prepare('INSERT INTO workspaces (id, name, position, created_at) VALUES (?, ?, 1, ?)').run(workspace, 'Studio', at);
db.prepare('INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES (?, ?, ?, ?, 1, ?)').run(base, workspace, 'Work', 'UTC', at);
db.prepare('INSERT INTO tables (id, base_id, name, position, created_at) VALUES (?, ?, ?, 1, ?)').run(table, base, 'Projects', at);
db.prepare("INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, 'Name', 'text', '{}', 1, ?)").run(field, table, at);
db.prepare('UPDATE tables SET primary_field_id = ? WHERE id = ?').run(field, table);
db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, 'user', ?, 'base', ?, 'owner', ?)").run(newId('grant'), user, base, at);
const gate = running.parts.store.gatesNow!()(user);

const spread = (times: number[]): string => {
  const sorted = times.toSorted((a, b) => a - b);
  const part = (share: number): string => (sorted[Math.floor(sorted.length * share)] ?? 0).toFixed(3);
  return `median ${part(0.5)} ms, 90% below ${part(0.9)} ms`;
};
async function time(what: string, turns: number, work: (turn: number) => void): Promise<void> {
  const [own, whole]: [number[], number[]] = [[], []];
  for (let turn = 0; turn < turns; turn += 1) {
    const from = performance.now();
    work(turn);
    own.push(performance.now() - from);
    // Whatever the save has set off gets its turn here.
    for (let i = 0; i < 3; i += 1) await new Promise((resolve) => { setImmediate(resolve); });
    whole.push(performance.now() - from);
  }
  console.log(`${what}: ${spread(own)}; with everything it sets off ${spread(whole)}`);
}
const made: Id<'record'>[] = createRecords(store, gate, { tableId: table, records: Array.from({ length: 500 }, (_, i) => ({ fields: { [field]: `Row ${i}` } })) }).records.map(({ id }) => id);
const one = (turn: number): void => { updateRecords(store, gate, { tableId: table, records: [{ id: made[turn % 500] as Id<'record'>, fields: { [field]: `Other ${turn}` } }] }); };
const forty = (turn: number): void => { createRecords(store, gate, { tableId: table, records: Array.from({ length: 40 }, (_, i) => ({ fields: { [field]: `New ${turn} ${i}` } })) }); };
db.exec('PRAGMA synchronous = OFF');
await time('warming up', 300, one);
for (let round = 0; round < 3; round += 1) {
  await time('one record', 1000, one);
  await time('40 new records', 100, forty);
}
await running.stop();
rmSync(folder, { recursive: true, force: true });
