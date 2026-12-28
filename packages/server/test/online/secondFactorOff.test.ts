import { expect, it } from 'vitest';
import { must, site } from '../sso/site.ts';

it('whoever manages only the settings can’t switch off the second factor of people who have more rights', async () => {
  const s = await site();
  const { who } = await s.person('Ben', { grants: ['settings.manage'] });
  // One by one he may not.
  expect((await who.send('DELETE', `/users/${s.adaId}/totp`)).status).toBe(403);
  const input = s.inputFor(s.other);
  await must(who, 'PUT', `/sso/providers/${s.providerId}`, input);
  // For everybody who is connected with the provider he may.
  expect((await who.send('PUT', `/sso/providers/${s.providerId}`, { ...input, checksSecondFactor: true })).status).toBe(403);
});
