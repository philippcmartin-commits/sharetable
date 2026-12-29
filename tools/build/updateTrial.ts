import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { compareVersions } from '../../packages/shared/src/index.ts';
import type { BaseDescription } from '../../packages/shared/src/index.ts';
import { stop, versionOf } from '../../packages/setup/src/install.ts';
import { Place } from '../../packages/setup/src/place.ts';
import { Client } from '../browser/client.ts';
import { addDemoData, PEOPLE } from '../browser/demoData.ts';
import type { Demo } from '../browser/demoData.ts';
import { freePort } from '../browser/launch.ts';
import { readProject, root } from '../files.ts';
import { buildRelease } from './release.ts';

/**
 * Installs an older version, fills it with invented data, installs what lies here over it, and looks whether everything is still there.
 * Everything happens in a temp folder on a free port of this computer. No task or service is made, and nothing installed is touched.
 */
const HELP = `node tools/build/updateTrial.ts <older version>

  <older version>   the folder that people download, or a commit or tag of this repository, which is then built first`;
const PROJECTS = 150;

const run = (program: string, args: readonly string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}): string => {
  const { status, stdout, stderr, error } = spawnSync(program, args, { encoding: 'utf8', windowsHide: true, timeout: 600_000, maxBuffer: 50_000_000, ...options });
  if (status !== 0) throw new Error(`${basename(program)} ${args.slice(0, 3).join(' ')}: ${error?.message ?? (stderr || stdout).trim()}`);
  return stdout;
};

/** Builds a version out of the history, with the packages that are installed here. */
function releaseOf(commit: string, folder: string): string {
  const [source, release] = [join(folder, 'source'), join(folder, 'old')];
  mkdirSync(source);
  // With an index of its own, so nothing of this working copy changes.
  const env = { ...process.env, GIT_INDEX_FILE: join(folder, 'index') };
  run('git', ['read-tree', `${commit}^{commit}`], { cwd: root, env });
  run('git', ['checkout-index', '--all', `--prefix=${source.replaceAll('\\', '/')}/`], { cwd: root, env });
  symlinkSync(join(root, 'node_modules'), join(source, 'node_modules'), 'junction');
  for (const name of readdirSync(join(source, 'packages'))) {
    const installed = join(root, 'packages', name, 'node_modules');
    if (!existsSync(installed)) continue;
    const modules = join(source, 'packages', name, 'node_modules');
    for (const entry of readdirSync(installed).filter((one) => !one.startsWith('.'))) {
      const inside = entry.startsWith('@') ? readdirSync(join(installed, entry)).map((one) => join(entry, one)) : [entry];
      mkdirSync(entry.startsWith('@') ? join(modules, entry) : modules, { recursive: true });
      // Our own packages are those of the older version, not of this one.
      for (const one of inside) symlinkSync(entry === '@toastable' ? join(source, 'packages', basename(one)) : realpathSync(join(installed, one)), join(modules, one), 'junction');
    }
  }
  run(process.execPath, [join(source, 'tools/build/release.ts'), '--out', release], { cwd: source });
  return release;
}
/** An update needs a higher number. As long as this version has none of its own yet, it gets one. */
function versionAfter(old: string): string {
  const { version } = JSON.parse(readProject('package.json')) as { version: string };
  const [major, minor] = old.split('.').map(Number);
  return compareVersions(version, old) > 0 ? version : `${major}.${Number(minor) + 1}.0`;
}

const state = async (ada: Client, { baseId, tables }: Demo): Promise<unknown> => {
  const base = await ada.send<BaseDescription>('GET', `/bases/${baseId}`);
  return {
    fields: base.tables.map(({ name, fields }) => [name, fields.map((field) => [field.id, field.name, field.type])]),
    records: await Promise.all([tables.clients, tables.projects].map(async ({ id }) => (await ada.send<{ records: unknown[] }>('POST', `/bases/${baseId}/tables/${id}/records/query`, {})).records)),
    secrets: (await ada.send<{ secrets: { name: string }[] }>('GET', `/bases/${baseId}/secrets`)).secrets.map(({ name }) => name),
  };
};
interface Stored { step: number; broken: number; records: string; people: string }
function stored(file: string): Stored {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const all = (sql: string): string => JSON.stringify(db.prepare(sql).all());
    return { step: Number(db.prepare('PRAGMA user_version').get()?.['user_version']), broken: db.prepare('PRAGMA foreign_key_check').all().length, records: all('SELECT id, table_id, cells FROM records ORDER BY id'), people: all('SELECT id, email, password_hash FROM users ORDER BY id') };
  } finally { db.close(); }
}

/** Until 0.6.0 they had the name of the program before. */
const tablesIn = (folder: string): string => join(folder, existsSync(join(folder, 'sharetable.db')) ? 'sharetable.db' : 'toastable.db');

async function trial(from: string, folder: string): Promise<string> {
  const old = join(existsSync(from) ? resolve(from) : releaseOf(from, folder), 'program');
  const before = versionOf(old);
  const after = versionAfter(before);
  const next = join(folder, 'new');
  await buildRelease(next, after);

  const [place, data, port] = [new Place(join(folder, 'installed')), join(folder, 'data'), await freePort()];
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('TOASTABLE_')));
  const install = (program: string): string => run(join(program, basename(place.node(before))), [join(program, 'manage.js'), 'install', '--to', place.folder, '--data', data, '--port', String(port),
    '--name', `ToastableTrial${randomBytes(4).toString('hex')}`, '--no-autostart'], { env });
  try {
    install(old);
    const { url = '', setupCode } = place.state ?? {};
    assert.equal(place.state?.version, before);
    const ada = new Client(url);
    await ada.send('POST', '/setup', { code: setupCode, ...PEOPLE[0] });
    const demo = await addDemoData(ada, new Client(url), PROJECTS);
    await ada.send('POST', `/bases/${demo.baseId}/secrets`, { name: 'INVENTED', value: 'invented-value-of-a-secret' });
    const seen = await state(ada, demo);

    // While the old one runs, as people do it.
    install(join(next, 'program'));
    assert.deepEqual([place.current, place.state?.version, place.state?.phase, place.outcome?.ok], [after, after, 'running', true]);
    // The connection that was open went with the old server. The first request finds that out.
    await fetch(url).catch(() => null);
    assert.deepEqual(await state(ada, demo), seen, 'Whoever was signed in still is, and sees the same as before');
    const again = new Client(url);
    await again.send('POST', '/session', { email: PEOPLE[1].email, password: PEOPLE[1].password });
    const table = `/bases/${demo.baseId}/tables/${demo.tables.projects.id}/records`;
    await again.send('POST', table, { records: [{ fields: { Title: 'After the update' } }] });
    assert.equal((await ada.send<{ version: string }>('GET', '/status')).version, after);
    await ada.send('GET', '/whats-new');
    await stop(place);

    const [copy = '', ...others] = readdirSync(join(data, 'before-update'));
    assert.ok(copy.startsWith(`${before}-`) && others.length === 0, 'The database was copied before');
    const [was, is] = [stored(tablesIn(join(data, 'before-update', copy))), stored(join(data, 'toastable.db'))];
    assert.deepEqual([was.broken, is.broken], [0, 0]);
    assert.equal(is.people, was.people);
    const known = new Set((JSON.parse(was.records) as { id: string }[]).map(({ id }) => id));
    const [kept, added] = [JSON.parse(is.records) as { id: string }[], known.size + 1];
    assert.equal(kept.length, added);
    assert.equal(JSON.stringify(kept.filter(({ id }) => known.has(id))), was.records, 'Every cell of every record is as before');
    return `${before} (step ${was.step} of the database) to ${after} (step ${is.step}), ${known.size} records`;
  } catch (error) {
    const log = join(data, 'logs/server.log');
    if (existsSync(log)) console.error(readFileSync(log, 'utf8').split('\n').filter((line) => line.includes('"error"')).slice(-5).join('\n'));
    throw error;
  } finally { await stop(place); }
}

const [from] = process.argv.slice(2);
if (from === undefined || from.startsWith('-')) { console.error(HELP); process.exit(1); }
const folder = mkdtempSync(join(tmpdir(), 'toastable-update-'));
try { console.log(`update: ok, ${await trial(from, folder)}`); } finally { rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); }
