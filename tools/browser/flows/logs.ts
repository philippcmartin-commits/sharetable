import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import type { Flow } from '../stage.ts';

/** A long log, made up on its way to the page: 7 to 5, then 4 to 2, then nothing. Gives back which older pages were asked for. */
async function longLog(page: Page, path: string, entry: (at: number) => object, cursor: (at: number) => string | number): Promise<string[]> {
  const asked: string[] = [];
  await page.route(`**/api/v1/${path}*`, async (route) => {
    const before = new URL(route.request().url()).searchParams.get('before');
    if (before !== null) { asked.push(before); await new Promise((resolve) => { setTimeout(resolve, 200); }); }
    const at = before === null ? [7, 6, 5] : before === String(cursor(5)) ? [4, 3, 2] : [];
    await route.fulfill({ json: { entries: at.map(entry), next: at.length > 0 ? cursor(at.at(-1) ?? 0) : null } });
  });
  return asked;
}
export const logs: Flow = {
  name: 'the logs of the administration show each older page once, and end', records: 60,
  async run(stage) {
    const page = await stage.signIn('ada');
    const mailId = (at: number): string => `mai${String(at).repeat(14)}`;
    const places = [
      { path: 'audit', to: '/admin/audit', button: 'Show older', row: /^Address 10\.0\.0\./, cursor: (at: number) => at,
        entry: (seq: number) => ({ seq, at: '2026-01-01T10:00:00.000Z', userId: null, action: 'signIn', targetId: null, address: `10.0.0.${seq}`, details: {} }) },
      { path: 'mail-server/log', to: '/admin/email', button: 'Show more', row: /^Person \d$/, cursor: mailId,
        entry: (at: number) => ({ id: mailId(at), at: '2026-01-01T10:00:00.000Z', to: { name: `Person ${at}` }, kind: 'daily', state: 'sent', problem: null, code: null, nextTryAt: null }) },
    ];
    for (const { path, to, button, row, cursor, entry } of places) {
      const asked = await longLog(page, path, entry, cursor);
      await page.goto(`${stage.site.url}${to}`);
      const older = page.getByRole('button', { name: button });
      await older.dblclick();
      await page.getByText(row).nth(5).waitFor();
      await page.waitForTimeout(300);
      assert.deepEqual([asked, await page.getByText(row).count()], [[String(cursor(5))], 6], 'Two clicks fetch one page');
      await older.click();
      await older.waitFor({ state: 'detached' });
      assert.deepEqual([asked.length, await page.getByText(row).count()], [2, 6]);
    }
  },
};
