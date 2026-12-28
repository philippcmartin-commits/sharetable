import { expect, test } from 'vitest';
import { firstAdmin } from '../app/client.ts';
import { ask, set, world } from '../network/world.ts';

test.each(['certificate', 'proxy'] as const)('an AI on another device works through the door with a %s, and stands in the audit log with its own address', async (kind) => {
  const { running, port } = await world();
  const { ada, baseId } = await firstAdmin(running);
  await ada.send('PATCH', '/ai/settings', { isOn: true });
  const { secret } = (await ada.send('POST', '/me/tokens', { name: 'Helper', canWrite: true, baseIds: [baseId] })).body as { secret: string };
  const isProxied = kind === 'proxy';
  const { authority } = await set(ada, isProxied ? { kind, port, address: 'https://tables.example.com', from: null, before: null } : { kind, port }, (answer) => answer.addresses.length > 0);
  const host = isProxied ? 'tables.example.com' : `studio-pc:${port}`;
  const post = (method: string, params: object = {}) => ask({
    port, host, method: 'POST', path: '/mcp', body: { jsonrpc: '2.0', id: 1, method, params }, plain: isProxied, ...(authority ? { ca: authority.certificate } : {}),
    headers: { authorization: `Bearer ${secret}`, 'mcp-protocol-version': '2025-11-25', ...(isProxied ? { 'x-forwarded-proto': 'https', 'x-forwarded-for': '203.0.113.9' } : {}) },
  });
  const called = await post('tools/call', { name: 'create_table', arguments: { base_id: baseId, name: 'From afar', fields: [{ name: 'Name', type: 'text' }] } });
  expect(called.text).toMatch(/tbl/);
  expect(called.status).toBe(200);
  expect(called.text).not.toContain('isError');
  const { entries } = (await ada.send('GET', '/audit')).body as { entries: { action: string; address: string }[] };
  expect(entries.find(({ action }) => action === 'createTable')?.address).toBe(isProxied ? '203.0.113.9' : '127.0.0.1');
  await ada.send('PATCH', '/ai/settings', { isOn: false });
  expect((await post('tools/list')).status).toBe(404);
});
