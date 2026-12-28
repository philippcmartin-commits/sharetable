import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { PASSWORD } from '../accounts/world.ts';
import { browser, startIn } from '../app/client.ts';
import { BACKUP_PASSWORD, original, restoreFrom } from './original.ts';
import { INSTALLATION, newSet, place } from './shelves.ts';

const nameIn = (data: string) => { const db = new DatabaseSync(join(data, 'sharetable.db'), { readOnly: true }); try { return db.prepare('SELECT name FROM bases').get()?.['name']; } finally { db.close(); } };

it('a newer copy without a password beside encrypted ones is not taken without a word', async () => {
  const p = place();
  p.db.exec("UPDATE bases SET name = 'Real'");
  p.sets.push(await newSet(BACKUP_PASSWORD));
  await p.round();
  // Whoever found the stick: any data folder of their own, with the name of the installation from the folder on the stick.
  const evil = place();
  evil.db.exec("UPDATE bases SET name = 'Evil'");
  evil.clock.ms = p.clock.ms + 86_400_000;
  await evil.round();
  cpSync(evil.root, p.root, { recursive: true, force: false });
  expect(p.root).toContain(INSTALLATION);
  // Nothing is proposed: the first can be a strange one, and the first with a password an old one.
  expect((await restoreFrom(p.target, [''])).error?.message).toContain('There is no copy with this number');
  const first = await restoreFrom(p.target, ['2', BACKUP_PASSWORD]);
  expect(first.error).toBeNull();
  expect(nameIn(first.data)).toBe('Real');
  // Chosen by its number, it comes with a warning.
  const refused = await restoreFrom(p.target, ['1', 'no']);
  expect(refused.text).toContain('This copy has no password, although others here do');
  expect(refused.error?.message).toBe('Nothing was changed.');
  expect(nameIn((await restoreFrom(p.target, ['1', 'yes'])).data)).toBe('Evil');
});

it('what was taken away after the copy works again after a restore, and the program says so', async () => {
  const o = await original();
  await o.set({ folders: [o.target], password: BACKUP_PASSWORD });
  await o.take();
  // Ben has to go, and loses everything.
  await o.must('ada', 'POST', '/session/confirm', { password: PASSWORD });
  const gone = await o.send('ada', 'PATCH', `/users/${o.ben}`, { suspended: true });
  expect((await browser(o.running.url).send('POST', '/session', { email: 'ben@example.com', password: PASSWORD })).status).not.toBe(200);
  const { text, error, data } = await restoreFrom(o.target, ['1', BACKUP_PASSWORD]);
  expect(error).toBeNull();
  const running = await startIn(data, { clock: () => o.clock.ms });
  const ben = browser(running.url);
  const back = await ben.send('POST', '/session', { email: 'ben@example.com', password: PASSWORD });
  const seen = await ben.send('POST', `${o.records(o.tasks)}/query`, {});
  expect([back.status, seen.status]).toEqual([200, 200]);
  expect(text).toContain('Whoever was suspended, removed or lost a role since then can use it again');
}, 60_000);
