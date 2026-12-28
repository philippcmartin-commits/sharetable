import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { lookAt } from '../src/found.ts';
import type { Job } from '../src/install.ts';
import { repair } from '../src/repair.ts';
import { madeUpSystem, makeTables, newPlace, release, textOf } from './world.ts';

/** The power goes off at the n-th change on the disk, as in `powerCuts.test.ts`. */
const power = vi.hoisted(() => ({ left: Infinity }));
vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>();
  const cut = <A extends unknown[], R>(run: (...given: A) => R) => (...given: A): R => {
    if (power.left <= 0) throw new Error('power cut');
    power.left -= 1;
    return run(...given);
  };
  // Without copying the 90 MB of Node each time. The first file alone is there if it is cut off in the middle.
  const link = (from: string, to: string): void => { cut(real.mkdirSync)(to); for (const name of real.readdirSync(from)) cut(real.linkSync)(`${from}/${name}`, `${to}/${name}`); };
  return { ...real, cpSync: link, copyFileSync: cut(real.copyFileSync), renameSync: cut(real.renameSync), rmSync: ((path, options) => { if (real.existsSync(path)) cut(real.rmSync)(path, options); }) as typeof real.rmSync, writeFileSync: cut(real.writeFileSync), mkdirSync: cut(real.mkdirSync) };
});
vi.mock('node:child_process', async (original) => ({ ...await original<typeof import('node:child_process')>(), spawnSync: () => ({ status: 0, stdout: 'ShareTable 1.0.0' }) }));

const answering = createServer((_, answer) => { answer.end('{"needed":false}'); });
beforeAll(() => new Promise<void>((done) => { answering.listen(0, '127.0.0.1', done); }));
afterAll(() => { answering.close(); answering.closeAllConnections(); });

const NAMES = ['sharetable.db', 'sharetable.db-wal', 'encryption.key'];
/** Each has its own name in it. */
const textsIn = (folder: string): string[] => [textOf(folder), ...NAMES.slice(1).map((name) => readFileSync(join(folder, name), 'utf8'))];
const FILES = ['node', 'node.exe', 'manage.js', 'package.json', 'server.js'];
it.each(['settings there', 'settings lost'])('a repair can be cut off at any step and done again, and the tables are the same at every moment: %s', async (kind) => {
  const given = release('1.0.0', 'quiet');
  let cuts = 0;
  for (let isCut = true; isCut; cuts += 1) {
    if (cuts > 80) throw new Error('It never came through');
    const { place, data, settings } = newPlace();
    makeTables(data, NAMES[0] ?? '');
    for (const name of NAMES.slice(1)) writeFileSync(join(data, name), name);
    mkdirSync(place.version('1.0.0'), { recursive: true });
    writeFileSync(join(place.version('1.0.0'), 'server.js'), 'half of it');
    for (const name of ['work', 'program.log']) writeFileSync(join(place.folder, name), '');
    place.state = { phase: 'stopped', version: '1.0.0', at: new Date(0).toISOString() };
    if (kind === 'settings there') place.settings = settings;
    // In place of a server: it is there at once.
    const start = (): void => { place.state = { phase: 'running', version: place.current ?? '', at: new Date(Date.now() + 5).toISOString(), url: `http://127.0.0.1:${(answering.address() as AddressInfo).port}` }; };
    const job: Job = { place, system: { ...madeUpSystem(place), start }, release: given, say: () => {}, warn: () => {}, signOfLifeMs: 1000 };
    const attempt = () => repair(job, { name: 'Test', port: 0, autostart: false, addToMenu: () => Promise.resolve(), ...(lookAt(job, 'Test')?.asksForTables ? { tables: data } : {}) });
    const tables = (): string[] => textsIn(data);

    power.left = cuts;
    isCut = await attempt().then(() => false, (error: unknown) => { if (!(error as Error).message.includes('power cut')) throw error; return true; });
    power.left = Infinity;
    expect([cuts, tables(), lookAt(job, 'Test') !== null, [null, data].includes(place.settingsFound?.data ?? null)]).toEqual([cuts, NAMES, true, true]);

    // The tables are copied before the first file of the program changes.
    const isUntouched = existsSync(join(place.version('1.0.0'), 'server.js')) && readFileSync(join(place.version('1.0.0'), 'server.js'), 'utf8') === 'half of it';
    const copies = existsSync(join(data, 'before-update')) ? readdirSync(join(data, 'before-update')) : [];
    expect([cuts, isUntouched || copies.some((one) => existsSync(join(data, 'before-update', one, 'complete')))]).toEqual([cuts, true]);

    await attempt();
    expect([cuts, tables(), place.settings.data, place.current, readdirSync(place.versions), readFileSync(place.command, 'utf8')]).toEqual([cuts, NAMES, data, '1.0.0', ['1.0.0'], 'the command']);
    expect(readdirSync(place.version('1.0.0')).every((name) => FILES.includes(name)) && !readFileSync(join(place.version('1.0.0'), 'server.js'), 'utf8').startsWith('half')).toBe(true);
    // A copy that says it is complete is one.
    for (const copy of readdirSync(join(data, 'before-update'))) if (existsSync(join(data, 'before-update', copy, 'complete'))) expect(textsIn(join(data, 'before-update', copy))).toEqual(NAMES);
    rmSync(place.folder, { recursive: true });
  }
  expect(cuts).toBeGreaterThan(18);
}, 120_000);
