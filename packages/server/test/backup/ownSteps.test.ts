import { expect, it } from 'vitest';
import { runOwnSteps } from '../../src/db/runOwnSteps.ts';
import { startIn } from '../app/client.ts';
import { BACKUP_PASSWORD, original, restoreFrom } from './original.ts';

it('own tables are in a backup and come back with it, into a program that doesn\'t know them, and their steps don\'t run again', async () => {
  const o = await original();
  const steps = [{ name: 'orders', sql: "CREATE TABLE own_orders (record_id TEXT NOT NULL) STRICT; INSERT INTO own_orders SELECT 'first';" }];
  runOwnSteps(o.db, steps);
  o.db.exec(`INSERT INTO own_orders VALUES ('${o.task}')`);
  await o.set({ folders: [o.target], password: BACKUP_PASSWORD });
  expect(await o.take()).toMatchObject({ folders: [{ copies: 1, problem: null }] });

  const { data, error } = await restoreFrom(o.target, ['1', BACKUP_PASSWORD]);
  expect(error).toBeNull();
  const { db } = (await startIn(data, { clock: () => o.clock.ms })).parts.store;
  const orders = () => db.prepare('SELECT record_id FROM own_orders').all().map((row) => row['record_id']);
  expect(orders()).toEqual(['first', o.task]);
  runOwnSteps(db, steps);
  expect(orders()).toEqual(['first', o.task]);
});
