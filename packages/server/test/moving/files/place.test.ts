import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dataFolder, firstAdmin, startIn } from '../../app/client.ts';
import { WorkPlace } from '../../../src/moving/files/place.ts';
import { wizard } from './importing.ts';

describe('the folder for what moves', () => {
  it('is emptied by a start, and what waited there is unknown then', async () => {
    const folder = dataFolder();
    const first = await startIn(folder);
    const { ada, workspaceId } = await firstAdmin(first);
    const { path } = await wizard(ada, workspaceId).begin({ 'a.csv': 'Name\nOne\n' });
    await first.stop();
    const moving = join(folder, 'moving');
    // As after a crash, too: nothing asks who put it there.
    mkdirSync(join(moving, 'left', 'parcel'), { recursive: true });
    writeFileSync(join(moving, 'left', 'parcel', 'parcel.json'), '{}');
    expect(readdirSync(moving)).toHaveLength(2);
    const second = await startIn(folder);
    expect(readdirSync(moving)).toEqual([]);
    const { status } = await fetch(`${second.url}/api/v1${path}`, { headers: { cookie: ada.cookie() } });
    expect(status).toBe(404);
  });
  it('counts for the storage while something is in it, and not afterwards', async () => {
    const server = await startIn(dataFolder());
    const { workPlace } = server.parts;
    const [one, other] = [await workPlace.room(), await workPlace.room()];
    const before = other.free;
    one.take(1000);
    expect(other.free).toBe(before - 1000);
    expect(() => { one.take(before); }).toThrow('noSpace');
    expect(other.free).toBe(before - 1000);
    one.give(400);
    expect(other.free).toBe(before - 600);
    await one.leave();
    await one.leave();
    expect(other.free).toBe(before);
    expect(existsSync(one.path)).toBe(false);
  });
  it('stops before the disk is full, whatever the settings allow', async () => {
    let [disk, used] = [1_000_001_000, 0];
    const use = { begin: (bytes: number) => { used += bytes; }, end: (bytes: number) => { used -= bytes; } };
    const room = await new WorkPlace({ folder: join(dataFolder(), 'moving'), use: use as never, measure: () => () => 1e13, freeDisk: () => disk }).room();
    room.take(900);
    disk = 0;
    // Not asked for every piece, but before the next large one.
    room.take(900);
    expect(() => { room.take(50_000_000); }).toThrow('noSpace');
    expect(used).toBe(1800);
    await room.leave();
    expect(used).toBe(0);
  });
});
