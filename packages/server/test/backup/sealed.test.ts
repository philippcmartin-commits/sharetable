import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import type { Id } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { storeNetwork, storedNetwork } from '../../src/data/accounts/network.ts';
import { networkNow, setNetworkOnServer } from '../../src/network/settings.ts';
import { makeAuthority } from '../../src/network/certificates.ts';
import { encrypt } from '../../src/accounts/encryption.ts';
import { startIn } from '../app/client.ts';
import { BACKUP_PASSWORD, original, restoreFrom } from './original.ts';

/** Open to others through a program in front on this computer, with an authority from before. */
async function openToOthers() {
  const o = await original();
  const { store, accounts } = o.running.parts;
  setNetworkOnServer({ store, accounts }, { kind: 'proxy', port: 4399, address: 'https://tables.example.com', from: null, before: null });
  const made = makeAuthority(['studio-pc'], accounts.clock());
  storeNetwork(store.db, { ...storedNetwork(store.db), authority: { certificate: made.certificate, keyEncrypted: encrypt(accounts.encryptionKey, 'certificate authority', made.privateKey), names: ['studio-pc'] } });
  return { o, made };
}

it('a restored copy is open to nobody else, and devices that trusted the original trust it too', async () => {
  const { o, made } = await openToOthers();
  await o.set({ folders: [o.target], password: BACKUP_PASSWORD });
  await o.take();
  const { data, error } = await restoreFrom(o.target, ['1', BACKUP_PASSWORD]);
  expect(error).toBeNull();
  const { parts } = await startIn(data, { clock: () => o.clock.ms });
  expect(networkNow(parts)).toMatchObject({ stored: { door: { kind: 'off' } }, authority: made });
});

it('without the key nothing stays that only the key could open, in no table there is or will be', async () => {
  const { o } = await openToOthers();
  await o.set({ folders: [o.target] });
  await o.take();
  const { data, error } = await restoreFrom(o.target, ['1']);
  expect(error).toBeNull();
  const db = new DatabaseSync(join(data, 'sharetable.db'), { readOnly: true });
  const sealed = db.prepare("SELECT t.name AS place, c.name AS name FROM sqlite_schema t JOIN pragma_table_info(t.name) c WHERE t.type = 'table' AND (c.name LIKE '%encrypted' OR c.name LIKE '%sealed%')").all();
  const left = sealed.filter(({ place, name }) => db.prepare(`SELECT 1 FROM "${String(place)}" WHERE "${String(name)}" IS NOT NULL AND typeof("${String(name)}") <> 'integer'`).get() !== undefined);
  db.close();
  expect(sealed.length).toBeGreaterThan(3);
  expect(left).toEqual([]);
  const { parts } = await startIn(data, { clock: () => o.clock.ms });
  expect(networkNow(parts)).toMatchObject({ stored: { door: { kind: 'off' } }, authority: null });
});

describe('snapshots of bases', () => {
  it('come along and open again with the key; without it none is offered any more', async () => {
    const o = await original();
    await o.must('ada', 'POST', `${o.inBase}/snapshots`, { name: 'Before' });
    await o.running.parts.moving.settled();
    const [snapshot] = (await o.must('ada', 'GET', `${o.inBase}/snapshots`)).snapshots;
    const sealed = join('snapshots', snapshot.id);
    await o.set({ folders: [o.target], password: BACKUP_PASSWORD });
    await o.take();

    const { data } = await restoreFrom(o.target, ['1', BACKUP_PASSWORD]);
    const { parts } = await startIn(data, { clock: () => o.clock.ms });
    const { id: userId } = snapshot.takenBy;
    const baseId = o.base as Id<'base'>;
    const { done } = parts.moving.restore({ baseId, snapshotId: snapshot.id, name: 'As before', userId, need: () => {} });
    expect(await done).toBeNull();
    expect(parts.store.db.prepare("SELECT count(*) AS n FROM bases WHERE name = 'As before' AND deleted_at IS NULL").get()).toEqual({ n: 1 });

    await o.set({ password: null });
    await o.take();
    const open = await restoreFrom(o.target, ['1']);
    expect(existsSync(join(open.data, sealed))).toBe(false);
    expect((await startIn(open.data, { clock: () => o.clock.ms })).parts.moving.snapshots(baseId)).toEqual([]);
  }, 30_000);

  it('one that is deleted while a backup is made keeps its file until the next start', async () => {
    const o = await original();
    await o.must('ada', 'POST', `${o.inBase}/snapshots`, { name: 'Before' });
    const { moving, backups } = o.running.parts;
    await moving.settled();
    const [{ id }] = (await o.must('ada', 'GET', `${o.inBase}/snapshots`)).snapshots;
    await o.set({ folders: [o.target] });
    await o.must('ada', 'POST', '/backups/take');
    await o.must('ada', 'DELETE', `${o.inBase}/snapshots/${id}`);
    expect(existsSync(join(o.folder, 'snapshots', id))).toBe(true);
    while ((await o.backups()).running) await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect((await o.backups()).folders[0]).toMatchObject({ filesMissing: 0, problem: null });
    await backups.cleaning(() => moving.recover());
    expect(existsSync(join(o.folder, 'snapshots', id))).toBe(false);
  }, 30_000);
});
