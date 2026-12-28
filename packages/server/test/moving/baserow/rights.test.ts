import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Id, MoveState } from '@sharetable/shared';
import { office } from '../../automationApi/office.ts';
import type { Office } from '../../automationApi/office.ts';
import { wizard } from '../files/importing.ts';
import { quickClock } from '../web/client.ts';
import { inventedBaserow } from './invented.ts';
import type { InventedServer } from './invented.ts';
import { SIGNED_IN } from './moving.ts';
import { studio } from './studio.ts';

let s: Office;
let server: InventedServer;
let workspaceId: string;
const at = (path: string): string => `/workspaces/${workspaceId}/${path}`;
const role = (who: Id<'user'>, given: string) => s.must('ada', 'PUT', at('access'), { principal: { type: 'user', id: who }, scope: { level: 'workspace', id: workspaceId }, role: given });
const body = () => ({ address: server.url, login: SIGNED_IN, databaseId: 50 });
beforeAll(async () => {
  s = await office({ reading: { clock: quickClock() } });
  server = await inventedBaserow(studio({ plan: '/media/plan.txt' }));
  await s.must('ada', 'PUT', '/settings/import-addresses', { addresses: [{ host: '127.0.0.1', port: server.port }] });
  workspaceId = (await s.must('ada', 'POST', '/workspaces', { name: 'New' })).id;
}, 30_000);
afterAll(() => server.stop());

it('matches only people whom the importer may know, and everybody else is a name', async () => {
  const maker = await s.person('maker', null);
  // The address of "ben" is in the invented workspace. He works in another base, and nobody has told the maker.
  const ben = await s.person('ben', 'editor');
  await role(maker, 'creator');
  await s.signIn('maker');
  const usersIn = (baseId: string): string[] => s.running.parts.store.db.prepare('SELECT DISTINCT value FROM records JOIN tables ON tables.id = table_id, json_tree(cells) WHERE base_id = ? AND value LIKE \'usr%\'').all(baseId).map(({ value }) => String(value));
  const imported = async (who: string): Promise<string[]> => {
    const steps = wizard({ send: (method, path, sent) => s.send(who, method, path, sent) }, workspaceId);
    const state = await steps.over((await s.must(who, 'POST', at('baserow/start'), body()) as MoveState).id);
    expect(state.status).toBe('ready');
    return usersIn(state.baseId!);
  };
  expect(await imported('maker')).not.toContain(ben);
  // Whoever manages the workspace knows everybody.
  expect(await imported('ada')).toEqual(expect.arrayContaining([ben]));
});

it('ends if the right is taken away while it reads', async () => {
  const late = await s.person('late', null);
  await role(late, 'creator');
  await s.signIn('late');
  let taken: Promise<unknown> | null = null;
  server.instead(({ path }, response) => {
    if (path !== '/api/database/rows/table/101/' || taken) return false;
    taken = role(late, 'viewer').finally(() => { response.destroy(); });
    return true;
  });
  const { id } = await s.must('late', 'POST', at('baserow/start'), body()) as MoveState;
  await s.running.parts.moving.settled();
  expect(s.running.parts.moving.read(late, id as Id<'move'>)).toMatchObject({ status: 'failed', problem: 'changed' });
  await s.signIn('late');
  expect((await s.send('late', 'POST', at('baserow/look'), body())).code).toBe('notAllowed');
});
