import { afterAll, beforeAll, expect, it } from 'vitest';
import { ADMIN, browser, dataFolder, firstAdmin, startIn } from '../app/client.ts';
import type { Browser } from '../app/client.ts';

let running: Awaited<ReturnType<typeof startIn>>;
let ada: Browser;
beforeAll(async () => { running = await startIn(dataFolder()); ({ ada } = await firstAdmin(running)); });
afterAll(async () => { await running.stop(); });
const mine = async (who: Browser = ada): Promise<unknown> => (await who.send('GET', '/session')).body.user.language;

it('is that of the browser until somebody chooses one, and then the same on every device', async () => {
  expect(await mine()).toBeNull();
  expect((await ada.send('PUT', '/me/language', { language: 'de' })).status).toBe(200);
  const other = browser(running.url);
  await other.send('POST', '/session', { email: ADMIN.email, password: ADMIN.password });
  expect([await mine(), await mine(other)]).toEqual(['de', 'de']);
  await other.send('PUT', '/me/language', { language: null });
  expect(await mine()).toBeNull();
});
it('is one that the app speaks', async () => {
  for (const language of ['nl', 'DE', '', 'toString', 1]) expect((await ada.send('PUT', '/me/language', { language })).code, String(language)).toBe('invalidRequest');
  expect(await mine()).toBeNull();
});
