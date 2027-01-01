import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import type { UpdatesAnswer } from '../../packages/shared/src/index.ts';
import { RELEASE_FILE, packName, toSign } from '../../packages/server/src/updates/signed.ts';
import { packed } from '../../packages/setup/src/arriving/pack.ts';
import { stop, versionOf } from '../../packages/setup/src/install.ts';
import { Place } from '../../packages/setup/src/place.ts';
import { Client } from '../browser/client.ts';
import { PEOPLE } from '../browser/demoData.ts';
import { freePort } from '../browser/launch.ts';
import { signedRelease } from './signRelease.ts';

/**
 * Installs the folder that `release.ts` made and lets it update itself twice and then to a version that doesn't run, with the real programs and a server that stands in for GitHub:
 * `node tools/build/selfUpdateTrial.ts <folder>`. In a temp folder, on a free port, without a task or service. With `--registered` the system starts it, as for everybody else;
 * that changes the computer, so it only works on one of GitHub.
 */
const [given, how] = process.argv.slice(2);
if (given === undefined) throw new Error('Say which folder: node tools/build/selfUpdateTrial.ts <folder>');
const isRegistered = how === '--registered';
if (isRegistered && process.env['GITHUB_ACTIONS'] !== 'true') throw new Error('This changes the computer. It only runs on one of GitHub');

const here = mkdtempSync(join(tmpdir(), 'toastable-update-'));
const [program, place, data, system] = [join(here, 'program'), new Place(join(here, 'installed')), join(here, 'data'), `${process.platform}-${process.arch}`];
const pair = generateKeyPairSync('ed25519');
const signing = (content: Buffer): string => sign(null, toSign(content), pair.privateKey).toString('base64url');
const before = versionOf(join(resolve(given), 'program'));
const [major, minor, patch] = before.split('.').map(Number);
const after = (steps: number): string => `${major}.${minor}.${Number(patch) + steps}`;

const files = new Map<string, string | Buffer>();
const github = createServer((request, response) => {
  const path = request.url ?? '';
  const isList = path.startsWith('/repos/');
  const found = isList ? JSON.stringify([...new Set([...files.keys()].map((one) => one.split('/').at(-2)))].map((tag) => ({ tag_name: tag, draft: false, prerelease: false, body: '' }))) : files.get(path);
  if (isList) response.setHeader('content-type', 'application/json');
  response.statusCode = found === undefined ? 404 : 200;
  response.end(found ?? '');
});
await new Promise<void>((done) => { github.listen(0, '127.0.0.1', done); });
const own = `127.0.0.1:${(github.address() as AddressInfo).port}`;

/** Only in the copies of this trial: another key and another GitHub. The real program has no switch for that. */
function change(folder: string, file: string, from: string | RegExp, to: string): void {
  const text = readFileSync(join(folder, file), 'utf8');
  const changed = text.replaceAll(from instanceof RegExp ? new RegExp(from, 'g') : from, () => to);
  assert.ok(changed !== text, `${file} has nothing like ${String(from)}`);
  writeFileSync(join(folder, file), changed);
}
function makeOurs(folder: string): void {
  const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as object;
  writeFileSync(join(folder, 'package.json'), JSON.stringify({ ...manifest, repository: 'github:invented/table', updateKeys: [pair.publicKey.export({ format: 'jwk' })['x']] }));
  change(folder, 'server.js', 'https://api.github.com', `http://${own}`);
  change(folder, 'server.js', /files: ["']https:\/\/github\.com["']/, `files: "http://${own}"`);
  change(folder, 'server.js', /hosts: \[\s*["']api\.github\.com["'][^\]]*\]/, `hosts: ["${own}"], allowed: [{ host: "127.0.0.1", port: ${own.split(':')[1] ?? ''} }]`);
}
function publish(version: string, harm: (folder: string) => void = () => {}): void {
  const folder = join(here, `made-${version}`);
  cpSync(program, folder, { recursive: true });
  for (const file of ['server.js', 'package.json']) change(folder, file, `"${before}"`, `"${version}"`);
  harm(folder);
  const content = packed(folder, 1);
  rmSync(folder, { recursive: true, force: true, maxRetries: 20 });
  const at = `/invented/table/releases/download/v${version}`;
  files.set(`${at}/${RELEASE_FILE}`, signedRelease(version, [{ system, content }], signing));
  files.set(`${at}/${packName(version, system)}`, content);
}
const possible = (answer: UpdatesAnswer): Extract<UpdatesAnswer, { isPossible: true }> => { if (!answer.isPossible) throw new Error('This copy can\'t look'); return answer; };
/** As the page does it. Resolves once the update is over, whichever way. */
async function press(ada: Client, version: string): Promise<{ seconds: number; answer: Extract<UpdatesAnswer, { isPossible: true }> }> {
  const began = Date.now();
  await ada.send('POST', '/updates/look', {});
  await ada.send('POST', '/updates/install', { version });
  let hasStopped = false;
  for (; Date.now() - began < 240_000; await pause(300)) {
    const answer = await ada.send<UpdatesAnswer>('GET', '/updates').then(possible, () => null);
    if (answer === null) { hasStopped = true; continue; }
    if (answer.installed === version || (answer.install?.failed && !answer.install.doing)) { assert.ok(hasStopped || answer.install?.failed, 'The server was away'); return { seconds: Math.round((Date.now() - began) / 1000), answer }; }
  }
  throw new Error(`Version ${version} never came`);
}
/** `folder`: whose program is asked. An installed one knows its own place. */
const manage = (folder: string, ...args: string[]): void => {
  const { status, stdout, stderr } = spawnSync(join(folder, process.platform === 'win32' ? 'node.exe' : 'node'), [join(folder, 'manage.js'), ...args], { encoding: 'utf8', windowsHide: true, timeout: 180_000 });
  // With 77 the launcher of Windows deletes what the running program held. Here the whole folder goes.
  if (status !== 0 && !(status === 77 && args[0] === 'remove')) throw new Error(`${args[0]}: ${stderr || stdout}`);
};
/** A new version that hangs, and then all programs end at once, as in a power cut. Afterwards the system, or whoever is there, starts Toastable again. */
async function pullThePlug(ada: Client, version: string): Promise<void> {
  const list = join(here, 'numbers');
  const write = `(await import("node:fs")).appendFileSync(${JSON.stringify(list)}, process.pid + " " + process.ppid + "\\n");`;
  publish(version, (folder) => {
    for (const [file, when, more] of [['manage.js', 'run', ''], ['server.js', 'start', 'await new Promise(() => { setInterval(() => {}, 1000); });']] as const) {
      writeFileSync(join(folder, file), `if (process.argv[2] === "${when}") { ${write} ${more} }\n${readFileSync(join(folder, file), 'utf8')}`);
    }
  });
  await ada.send('POST', '/updates/look', {});
  await ada.send('POST', '/updates/install', { version });
  const lines = (): string[] => (existsSync(list) ? readFileSync(list, 'utf8').trim().split('\n') : []);
  for (let i = 0; i < 600 && lines().length < 2; i += 1) await pause(200);
  assert.equal(lines().length, 2, 'The new keeper and its server have begun');
  assert.deepEqual([place.current, place.now, place.trial?.step], [after(2), version, 'trying']);
  // Only numbers that these copies have written themselves: the keeper above, the one below it, and the server.
  const [above, below, server] = [lines()[0]?.split(' ')[1], ...lines().map((line) => line.split(' ')[0])].map(Number);
  for (const number of [above, below, server]) if (number !== undefined && number > 1) try { process.kill(number, 'SIGKILL'); } catch { /* It has ended with the one above. */ }
  await pause(1500);
  if (!place.isRunning) manage(place.version(after(2)), 'start');
}
const decided = async (): Promise<void> => { for (let i = 0; i < 300 && (place.trial !== null || place.outcome === null); i += 1) await pause(200); assert.equal(place.trial, null); };

try {
  cpSync(join(resolve(given), 'program'), program, { recursive: true });
  makeOurs(program);
  const port = await freePort();
  manage(program, 'install', '--to', place.folder, '--data', data, '--port', String(port), '--name', `ToastableTrial${randomBytes(4).toString('hex')}`, ...(isRegistered ? [] : ['--no-autostart']));
  const { url = '', setupCode } = place.state ?? {};
  const ada = new Client(url);
  await ada.send('POST', '/setup', { code: setupCode, ...PEOPLE[0] });
  await ada.send('PATCH', '/settings', { askForUpdates: true });
  const { id } = await ada.send('POST', '/workspaces', { name: 'Made before' });
  const isThere = async (): Promise<boolean> => (await ada.send<{ workspaces: { id: string }[] }>('GET', '/workspaces')).workspaces.some((one) => one.id === id);

  const took: number[] = [];
  for (const version of [after(1), after(2)]) {
    publish(version);
    const { seconds, answer } = await press(ada, version);
    assert.equal(answer.installed, version, `${answer.install?.failed?.said ?? ''}\n${place.state?.problem ?? ''}`);
    await decided();
    assert.deepEqual([place.current, place.outcome?.ok, await isThere()], [version, true, true]);
    took.push(seconds);
  }
  // Ready at the next look: the folders that nobody needs go once the trial is over.
  for (let i = 0; i < 50 && readdirSync(place.versions).includes('download'); i += 1) await pause(200);
  assert.ok(readdirSync(place.versions).includes(after(1)) && !readdirSync(place.versions).includes('download'), 'The one before stays, the download goes');

  // It says which version it is, and then it doesn't run.
  publish(after(3), (folder) => { writeFileSync(join(folder, 'server.js'), `if (process.argv.includes("start")) { console.error("made to fail"); process.exit(1); }\n${readFileSync(join(folder, 'server.js'), 'utf8')}`); });
  const { answer } = await press(ada, after(3));
  assert.equal(answer.installed, after(2));
  assert.match(answer.install?.failed?.said ?? '', /made to fail/);
  assert.deepEqual([place.current, place.outcome?.ok, place.trial, await isThere()], [after(2), false, null, true]);

  // Stopped and started again, it comes back as the version that is chosen now.
  await stop(place);
  await pause(1500);
  manage(place.version(after(2)), 'start');
  assert.deepEqual([place.state?.phase, place.state?.version, await isThere()], ['running', after(2), true]);
  await pullThePlug(ada, after(4));
  for (let i = 0; i < 600 && !(place.trial === null && place.outcome?.to === after(4) && place.state?.phase === 'running' && place.isRunning); i += 1) await pause(200);
  assert.deepEqual([place.current, place.state?.version, place.outcome?.ok, place.outcome?.reason, await isThere()], [after(2), after(2), false, 'The update was cut off', true]);
  console.log(`selfUpdate: ok, ${before} to ${after(1)} and ${after(2)} in ${took.join(' and ')} seconds, and back from ${after(3)}, which doesn't run, and from ${after(4)}, where the power went${isRegistered ? ', started by the system' : ''}`);
} catch (error) {
  for (const log of [place.log, join(data, 'logs', 'server.log')]) if (existsSync(log)) console.error(readFileSync(log, 'utf8').split('\n').slice(-25).join('\n'));
  throw error;
} finally {
  if (existsSync(place.folder)) await stop(place).catch((error: unknown) => { console.error(error); });
  if (isRegistered) manage(place.version(place.current ?? before), 'remove');
  github.closeAllConnections();
  github.close();
  rmSync(here, { recursive: true, force: true, maxRetries: 40, retryDelay: 250 });
}
