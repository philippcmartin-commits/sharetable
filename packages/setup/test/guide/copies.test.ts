import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { stop } from '../../src/install.ts';
import { lastBackup } from '../../src/guide/glance.ts';
import { sizeText, whenText } from '../../src/guide/moments.ts';
import { COPIES, withApp } from './installed.ts';

it('shows on the first page how it is: since when, who can come in, the last good backup, free space', async () => {
  const { app, place, data } = await withApp();
  for (const one of ['It is running', 'Running since today,', 'Who can come in Only this computer', 'Last good backup Not known yet', 'Version 1.0.0', data]) expect(app.text).toContain(one);
  expect(app.text).toMatch(/Free space [\d.,]+ (GB|MB) of [\d.,]+ GB/);
  place.copies = COPIES;
  // From the fifth of December. That is too long ago.
  expect((await app.go('/home')).text).toMatch(/Last good backup .*Dec 2026, \d\d:00 Look at “Copies of your tables”/);
  await stop(place);
  await app.go('/home');
  expect([app.text.includes('It is not running'), app.text.includes('Running since'), app.text.includes('Last good backup')]).toEqual([true, false, true]);
});
it('takes the newest good backup of all folders, and says when somebody should look', () => {
  const now = Date.parse('2026-12-02T03:00:00.000Z');
  const [good] = COPIES.folders;
  if (!good) throw new Error('No folder');
  const at = (day: string) => ({ ...good, good: { at: `2026-${day}T03:00:00.000Z`, bytes: 1 } });
  const bad = (...folders: typeof good[]) => lastBackup({ copies: { folders, bases: [] } }, now).isBad;
  expect([bad(at('12-01')), bad(at('11-20'), at('12-01')), bad(at('11-20')), bad(), lastBackup({ copies: null }, now).isBad]).toEqual([false, false, true, true, false]);
});
it('writes times and sizes as people say them', () => {
  const now = new Date(2026, 11, 28, 9, 0);
  const at = (...when: [number, number, number, number]) => whenText(new Date(2026, ...when).toISOString(), now);
  expect([at(11, 28, 0, 5), at(11, 27, 23, 59), at(11, 26, 8, 0), whenText('nothing', now)]).toEqual(['today, 00:05', 'yesterday, 23:59', '26 Dec 2026, 08:00', '']);
  expect([sizeText(143_400_000_000), sizeText(4_840_000_000), sizeText(48_200_000), sizeText(12)]).toEqual(['143 GB', '4.8 GB', '48 MB', '0 kB']);
});

it('shows the last backups and snapshots, to look only', async () => {
  const { app, place, computer, url } = await withApp();
  expect((await app.go('/copies')).text).toContain('hasn’t said yet');
  place.copies = COPIES;
  await app.go('/copies');
  for (const one of ['E:\\Backups', '48 MB', 'Good ones there 6', 'F:\\Old stick', 'Damaged ones there 2', 'The folder can’t be found', 'Garden <plans>', 'taken by hand', 'taken by itself']) expect(app.text).toContain(one);
  // Nothing can be brought back or deleted from here: every button only opens a page where people sign in.
  expect([...app.page.matchAll(/<form method="post" action="([^"]*)"/g)].map(([, action]) => action)).toEqual(['open-page', 'open-page', 'open-page']);
  await app.send('/open-page', { page: 'appAAAAAAAAAAAAAA' });
  expect([app.path, app.gone]).toEqual(['/opened', `${url}/appAAAAAAAAAAAAAA/snapshots`]);
  await app.send('/open-page', { page: 'backups' });
  expect(app.gone).toBe(`${url}/admin/backups`);
  computer.asked.length = 0;
  for (const page of ['not-an-id/../admin', '//evil.example', 'toString', '']) expect((await app.send('/open-page', { page })).path).toBe('/home');
  expect(computer.asked).toEqual([]);
  await stop(place);
  expect((await app.go('/copies')).text).toContain('how it was the last time');
  place.copies = { folders: [], bases: [] };
  expect((await app.go('/copies')).text).toContain('If this computer breaks, your tables are gone');
});
it('what the file with the copies says is only read, and goes with the program', async () => {
  const { app, place } = await withApp();
  place.copies = COPIES;
  const text = (): string => readFileSync(join(place.folder, 'copies.json'), 'utf8');
  const before = text();
  for (const path of ['/home', '/copies', '/troubles']) await app.go(path);
  expect(text()).toBe(before);
  await stop(place);
  place.dropFiles();
  expect(place.copies).toBeNull();
});
