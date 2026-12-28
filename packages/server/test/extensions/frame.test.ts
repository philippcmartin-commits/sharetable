import { expect, it } from 'vitest';
import { framePage } from '@sharetable/extension-kit';
import { firstAdmin, dataFolder, startIn } from '../app/client.ts';

it('the page for extensions has a policy of its own and never belongs to the app, whoever opens it', async () => {
  const { url } = await startIn(dataFolder());
  const answer = await fetch(`${url}/extension-frame`);
  expect([answer.status, await answer.text()]).toEqual([200, framePage().html]);
  const policy = answer.headers.get('content-security-policy') ?? '';
  expect(policy).toContain(framePage().headers['content-security-policy']);
  expect(policy).toMatch(/, sandbox allow-scripts; frame-ancestors 'self'$/);
  expect(policy).not.toMatch(/allow-same-origin|script-src 'self'/);
  expect(Object.fromEntries(answer.headers)).toMatchObject({ 'x-frame-options': 'SAMEORIGIN', 'x-content-type-options': 'nosniff', 'content-type': 'text/html; charset=utf-8' });
  expect(answer.headers.getSetCookie()).toEqual([]);
});
it('the app may show frames of its own server, and nobody may show the app in one', async () => {
  const running = await startIn(dataFolder());
  const { ada } = await firstAdmin(running);
  const answer = await fetch(`${running.url}/api/v1/workspaces`, { headers: { cookie: ada.cookie() } });
  const policy = answer.headers.get('content-security-policy') ?? '';
  expect(policy.split('; ').filter((one) => one.startsWith('frame'))).toEqual(["frame-src 'self'", "frame-ancestors 'none'"]);
  expect(answer.headers.get('x-frame-options')).toBe('DENY');
});
