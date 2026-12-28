import { expect, it } from 'vitest';
import type { TokenRight } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { office } from '../automationApi/office.ts';

it('can be made smaller at once and larger only with the password again, by its owner alone', async () => {
  const w = await office();
  await w.person('mia', 'owner');
  const { id, secret } = await w.must('ada', 'POST', '/me/tokens', { name: 'Report', canWrite: false, tables: [{ tableId: w.tasks, rights: ['read', 'change'] }, { tableId: w.log, rights: ['read'] }] });
  const url = `${w.running.url}/api/v1${w.inBase}/tables`;
  const ask = async (method: string, tableId: string, rest: string, body: object) => (await fetch(`${url}/${tableId}/records${rest}`, { method, headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: JSON.stringify(body) })).status;
  const read = (tableId: string) => ask('POST', tableId, '/query', {});
  const change = (tables: readonly (readonly [string, readonly TokenRight[]])[], who = 'ada') => w.send(who, 'PATCH', `/me/tokens/${id}`, { tables: tables.map(([tableId, rights]) => ({ tableId, rights })) });
  const [row] = (await w.must('ada', 'POST', `${w.inBase}/tables/${w.tasks}/records`, { records: [{ fields: { [w.name]: 'Poster' } }] })).records;
  const write = () => ask('PATCH', w.tasks, '', { records: [{ id: row.id, fields: { [w.name]: 'Banner' } }] });
  expect([await read(w.tasks), await read(w.log), await write()]).toEqual([200, 200, 200]);

  w.clock.ms += 60 * 60 * 1000;
  expect((await change([[w.tasks, ['read']]])).status).toBe(200);
  expect([await read(w.tasks), await read(w.log), await write()], 'from the next request on').toEqual([200, 404, 403]);
  for (const wider of [[[w.tasks, ['read', 'change']]], [[w.tasks, ['read']], [w.log, ['read']]]] as const) expect((await change(wider)).body.error.code).toBe('passwordNeeded');
  expect((await w.send('ada', 'PATCH', `/me/tokens/${id}`, { baseIds: [w.base], tables: [] })).body.error.code).toBe('passwordNeeded');
  expect([await read(w.log), await write()]).toEqual([404, 403]);
  expect((await change([[w.tasks, ['read']]], 'mia')).body.error.code, 'somebody else\'s token').toBe('notFound');

  await w.must('ada', 'POST', '/session/confirm', { password: PASSWORD });
  expect((await change([[w.tasks, ['read', 'change']]])).status).toBe(200);
  expect(await write()).toBe(200);
  await w.running.stop();
}, 20_000);
