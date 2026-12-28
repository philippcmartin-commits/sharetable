import { expect, it } from 'vitest';
import { PASSWORD } from '../accounts/world.ts';
import { office } from '../automationApi/office.ts';

/** Mia has everything through one group, and a token for one table. */
async function throughGroup() {
  const o = await office();
  const mia = await o.person('mia', null);
  const { id: group } = await o.must('ada', 'POST', '/groups', { name: 'Crew' });
  await o.must('ada', 'PUT', `${o.inBase}/access`, { principal: { type: 'group', id: group }, scope: { level: 'base', id: o.base }, role: 'owner' });
  const member = async (isIn: boolean) => { await o.must('ada', 'PATCH', `/groups/${group}`, isIn ? { add: [mia] } : { remove: [mia] }); };
  await member(true);
  await o.signIn('mia');
  const { id, secret } = await o.must('mia', 'POST', '/me/tokens', { name: 'Report', canWrite: false, tables: [{ tableId: o.tasks, rights: ['read', 'create', 'change'] }] });
  const ask = async (path: string, body: object) => (await fetch(`${o.running.url}/api/v1${o.records(o.tasks)}${path}`, { method: 'POST', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: JSON.stringify(body) })).status;
  return { o, mia, group, member, id, both: async () => [await ask('/query', {}), await ask('', { records: [{ fields: { [o.name]: 'x' } }] })] };
}

it('ends with the only group that gave its owner anything, and works again with it', async () => {
  const { o, group, member, both } = await throughGroup();
  expect(await both()).toEqual([200, 200]);
  await member(false);
  expect(await both()).toEqual([404, 404]);
  await member(true);
  expect(await both()).toEqual([200, 200]);
  await o.must('ada', 'DELETE', `/groups/${group}`);
  expect(await both()).toEqual([404, 404]);
  await o.running.stop();
}, 20_000);

it('is gone for good when its owner is suspended', async () => {
  const { o, mia, both } = await throughGroup();
  await o.must('ada', 'PATCH', `/users/${mia}`, { suspended: true });
  expect(await both()).toEqual([401, 401]);
  await o.must('ada', 'PATCH', `/users/${mia}`, { suspended: false });
  expect(await both(), 'a stolen one must not come back with the account').toEqual([401, 401]);
  await o.running.stop();
}, 20_000);

it('two changes at once never leave it with more than the smaller one, without the password', async () => {
  const { o, id } = await throughGroup();
  const own = async () => (await o.must('mia', 'GET', '/me/tokens')).tokens.find((one: { id: string }) => one.id === id).tables[0].rights;
  const change = (rights: string[]) => o.send('mia', 'PATCH', `/me/tokens/${id}`, { tables: [{ tableId: o.tasks, rights }] });
  for (let round = 0; round < 5; round += 1) {
    await o.must('mia', 'POST', '/session/confirm', { password: PASSWORD });
    expect((await change(['read', 'create', 'change'])).status, 'control: with the password').toBe(200);
    o.clock.ms += 60 * 60 * 1000;
    const all = [change(['read']), change(['read', 'create', 'change']), o.send('mia', 'PATCH', `/me/tokens/${id}`, { name: `Report ${round}` })];
    await Promise.all(round % 2 === 0 ? all : all.toReversed());
    expect(await own()).toEqual(['read']);
  }
  await o.running.stop();
}, 20_000);
