import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { freePort } from '../browser/launch.ts';

/**
 * Tries the file that people double-click: `node tools/build/trySetup.ts dist/Toastable-Setup.exe`. Answers the questions of its pages without a browser, asks the
 * Toastable that it made, damages it, lets the file repair it, and looks whether it cleans up. All of it happens in one folder for temporary files, as a rehearsal: no window opens, and nothing of the
 * computer is changed.
 */
const [given] = process.argv.slice(2);
if (given === undefined) throw new Error('Say which file: node tools/build/trySetup.ts <file>');
const file = resolve(given);
const here = mkdtempSync(join(tmpdir(), 'toastable-try-'));
const [temp, folder, image] = ['temp', 'try', 'image'].map((name) => join(here, name)) as [string, string, string];
const program = join(folder, 'program');
const wait = (ms: number): Promise<void> => new Promise((done) => { setTimeout(done, ms); });
async function until(what: string, isSo: () => boolean | Promise<boolean>, seconds = 120): Promise<void> {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(100)) if (await isSo()) return;
  throw new Error(`${what} didn't happen`);
}
const isMac = file.endsWith('.dmg');
mkdirSync(temp);
if (isMac) execFileSync('/usr/bin/hdiutil', ['attach', file, '-nobrowse', '-readonly', '-mountpoint', image], { stdio: 'inherit' });
const began = Date.now();
const say = (what: string): void => { console.log(`${((Date.now() - began) / 1000).toFixed(1)} s  ${what}`); };
const [command, ...before] = isMac ? [join(image, 'Toastable.app/Contents/MacOS/Toastable')] : file.endsWith('.run') ? ['/bin/sh', file] : [file];
const port = await freePort();
const nodeName = process.platform === 'win32' ? 'node.exe' : 'node';
const versionNow = (): string => join(program, 'versions', readFileSync(join(program, 'current'), 'utf8').trim());
const manage = (word: string): void => { spawnSync(join(versionNow(), nodeName), [join(versionNow(), 'manage.js'), word], { stdio: 'ignore' }); };
const hashOf = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex');

/** Opens the file, answers with `answers`, and waits until its pages say `end`. Then the window is closed, and it has to clean up. */
async function session(answers: readonly (readonly [string, Record<string, string>])[], end: string, look: (page: (path: string) => Promise<string>) => Promise<void>): Promise<void> {
  const address = join(folder, 'address.txt');
  rmSync(address, { force: true });
  const setup = spawn(command, [...before, '--rehearse', folder, '--port', String(port)], { env: { ...process.env, TMP: temp, TEMP: temp, TMPDIR: temp }, stdio: ['ignore', 'ignore', 'inherit'] });
  const ended = once(setup, 'exit');
  const closed = new AbortController();
  try {
    await until('The first page', () => { assert.equal(setup.exitCode, null, 'It ended before it showed a page'); return existsSync(address); });
    say('shows its first page');
    const entrance = new URL(readFileSync(address, 'utf8').trim());
    const inside = new URL((await fetch(entrance, { redirect: 'manual' })).headers.get('location') ?? '', entrance);
    let news = '';
    // As an open window does. Closing it at the end lets the setup end.
    const window = fetch(new URL('live?on=waiting', inside), { signal: closed.signal }).then(async ({ body }) => { for await (const part of body ?? []) news += Buffer.from(part).toString(); }).catch(() => {});
    for (const [path, form] of answers) {
      const answer = await fetch(new URL(path, inside), { method: 'POST', headers: { origin: entrance.origin }, body: new URLSearchParams(form) });
      assert.equal(answer.status, 200, `The answer to "${path}"`);
    }
    await until(`"${end}"`, () => {
      assert(!news.includes('/problem"'), 'It says that something went wrong');
      return news.includes(end);
    });
    await look(async (path) => (await fetch(new URL(path, inside))).text());
    closed.abort();
    await window;
    assert.deepEqual(await ended, [0, null], 'How it ended');
    assert.deepEqual(readdirSync(temp), [], 'What it left behind');
    say('ended and cleaned up');
  } finally {
    // Without its window it ends and cleans up by itself, also after a failure.
    closed.abort();
    await Promise.race([ended, wait(15_000)]);
    setup.kill();
  }
}

try {
  const tables = join(folder, 'tables');
  const answers = async (): Promise<unknown> => (await fetch(`http://localhost:${port}/api/v1/setup`)).json();
  await session([['computer', { use: 'me' }], ['data', { folder: tables }]], '/opened"', async () => {
    // What a browser would be started with. The code of the first admin stands only behind it.
    const handed = readFileSync(join(folder, 'tab.txt'), 'utf8').trim();
    assert(!handed.includes('#') && !handed.includes('setup'), 'What it gives to a browser');
    assert.match((await fetch(handed, { redirect: 'manual' })).headers.get('location') ?? '', new RegExp(`^http://localhost:${port}/setup\\?for=me#.`));
    assert.deepEqual(await answers(), { needed: true, canLook: true });
    say('made a Toastable that answers');
  });
  manage('stop');
  const was = hashOf(join(tables, 'toastable.db'));
  for (const file of [join(versionNow(), 'server.js'), join(program, process.platform === 'win32' ? 'Toastable.cmd' : 'toastable'), join(program, 'current')]) rmSync(file);
  await session([['repair', {}]], '/repaired"', async (page) => {
    for (const one of ['The program files were missing or damaged', 'What starts Toastable was missing', 'which version runs', String(port)]) assert((await page('repaired')).includes(one), `The last page says "${one}"`);
    assert.deepEqual(await answers(), { needed: true, canLook: true });
    const [copy = ''] = readdirSync(join(tables, 'before-update')).filter((name) => name.startsWith('repair-'));
    assert.equal(hashOf(join(tables, 'before-update', copy, 'toastable.db')), was, 'The copy is the tables as they were');
    say('repaired it');
  });
} finally {
  if (existsSync(join(program, 'current'))) manage('stop');
  if (isMac) spawnSync('/usr/bin/hdiutil', ['detach', image]);
  rmSync(here, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
}
