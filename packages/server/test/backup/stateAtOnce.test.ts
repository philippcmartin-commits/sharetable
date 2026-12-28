import { expect, it, vi } from 'vitest';
import type { BackupsAnswer } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { office } from '../mail/office.ts';
import { folder } from './shelves.ts';

const disk = vi.hoisted(() => ({ wait: null as Promise<void> | null }));
vi.mock('../../src/backup/places.ts', async (original) => {
  const places = await original<typeof import('../../src/backup/places.ts')>();
  return { ...places, async lookAt(path: string) { await disk.wait; return places.lookAt(path); } };
});

it('a backup that ends while the disk is looked at is not called finished without its copy, or a page that waits for it would stop asking', async () => {
  const { ada, must, running } = await office();
  const read = (): Promise<BackupsAnswer> => must(ada, 'GET', '/backups');
  await must(ada, 'POST', '/session/confirm', { password: PASSWORD });
  await must(ada, 'PATCH', '/backups', { folders: [folder()] });
  let goOn = (): void => {};
  disk.wait = new Promise((resolve) => { goOn = resolve; });
  // Answers with the state after it has begun, so it waits for the disk as well.
  const begun = must(ada, 'POST', '/backups/take');
  const copies = running.parts.store.db.prepare('SELECT copies FROM backup_folders');
  await vi.waitFor(() => { expect(copies.get()?.['copies']).toBe(1); }, { timeout: 20_000 });
  goOn();
  const { running: progress, folders: [first] } = await begun as BackupsAnswer;
  expect(progress !== null || first?.copies === 1).toBe(true);
  await vi.waitFor(async () => { expect(await read()).toMatchObject({ running: null, folders: [{ copies: 1 }] }); }, { timeout: 5000 });
});
