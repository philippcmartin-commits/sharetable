import { expect, it } from 'vitest';
import { office } from '../../automationApi/office.ts';
import { form, wizard } from './importing.ts';

it('an import is unknown to everybody else, also with the same rights in the workspace', async () => {
  const s = await office();
  const other = await s.person('other', null);
  await s.must('ada', 'PUT', `/workspaces/${s.workspaceId}/access`, { principal: { type: 'user', id: other }, scope: { level: 'workspace', id: s.workspaceId }, role: 'creator' });
  await s.signIn('other');
  const { path } = await wizard({ send: (method, at, body) => s.send('ada', method, at, body) }, s.workspaceId).begin({ 'a.csv': 'Name\nOne\n' });
  const asks: [string, string, unknown?][] = [['GET', ''], ['POST', '/files', form('Name\nTwo\n', 'b.csv')], ['PATCH', '/files/1', { hasHeader: false }], ['DELETE', '/files/1'], ['POST', '/start', {}], ['DELETE', '']];
  const unknown = await s.send('other', 'GET', `${path.slice(0, -3)}zzz`);
  for (const [method, more, body] of asks) expect(await s.send('other', method, path + more, body), `${method} ${more}`).toMatchObject({ status: 404, code: unknown.code });
  // They have one of their own, and Ada's is as it was.
  expect((await s.send('other', 'POST', `/workspaces/${s.workspaceId}/imports`)).status).toBe(200);
  expect((await s.must('ada', 'GET', path)).files).toHaveLength(1);
});
