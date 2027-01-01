import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { InstallState } from '@toastable/shared';
import { Installing } from '../../src/updates/installing.ts';
import type { Installer } from '../../src/updates/installing.ts';
import { RELEASE_FILE, packName, toSign } from '../../src/updates/signed.ts';
import { signedRelease } from '../../../../tools/build/signRelease.ts';
import { web } from '../scripts/web.ts';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const KEY = String(publicKey.export({ format: 'jwk' })['x']);
const signing = (content: Buffer): string => sign(null, toSign(content), privateKey).toString('base64url');
const [SYSTEM, CONTENT] = ['win32-x64', Buffer.from('the whole program'.repeat(1000))];
const PAGE = '/invented/table/releases/download/v1.1.0/';
const ends: (() => unknown)[] = [];
afterEach(async () => { for (const end of ends.splice(0)) await end(); });

type Files = Record<string, Buffer | string | ((response: ServerResponse) => void)>;
const release = (version = '1.1.0', content = CONTENT, system = SYSTEM): Files => ({ [`${PAGE}${RELEASE_FILE}`]: signedRelease(version, [{ system, content }], signing), [`${PAGE}${packName(version, system)}`]: content });
/** Against a server of this test that stands in for GitHub. */
async function installing(files: Files, { failed = null, answers = true }: { failed?: Installer['failed']; answers?: boolean } = {}) {
  const { url, port, seen } = await web((request, response) => {
    const file = files[request.path];
    if (typeof file === 'function') file(response); else if (file === undefined) { response.statusCode = 404; response.end('Not Found'); } else response.end(file);
  });
  const folder = join(mkdtempSync(join(tmpdir(), 'toastable-app-')), 'download');
  const asked: string[] = [];
  let refuse: (version: string, said: string) => void = () => {};
  const installer: Installer = { folder, failed, ask: (version) => { asked.push(version); return answers; }, whenRefused: (tell) => { refuse = tell; } };
  const made = new Installing({
    project: { owner: 'invented', name: 'table' }, keys: [KEY], installer, system: SYSTEM,
    addresses: { api: url, files: url, web: { hosts: [`127.0.0.1:${port}`], allowed: [{ host: '127.0.0.1', port }], limits: { patienceSeconds: 0 }, resolve: () => Promise.reject(new Error('No name is looked up in a test')) } },
  });
  ends.push(async () => { await made.close(); rmSync(join(folder, '..'), { recursive: true, force: true }); });
  const until = async (is: (state: InstallState) => boolean): Promise<InstallState> => { for (let i = 0; i < 500 && !is(made.state); i += 1) await new Promise((done) => { setTimeout(done, 10); }); return made.state; };
  return { made, folder, asked, seen, port, until, over: () => until(({ doing }) => doing?.step !== 'loading'), refuse: (...given: [string, string]) => { refuse(...given); } };
}

it('downloads, checks and asks the program above to go on', async () => {
  const { made, folder, asked, over, seen } = await installing(release());
  expect(made.state).toEqual({ doing: null, failed: null });
  made.begin('1.1.0');
  expect(made.state.doing).toEqual({ version: '1.1.0', step: 'loading', part: 0 });
  expect(() => { made.begin('1.1.0'); }).toThrow('already');
  expect(await over()).toEqual({ doing: { version: '1.1.0', step: 'installing', part: 1 }, failed: null });
  expect([asked, readFileSync(join(folder, packName('1.1.0', SYSTEM))).equals(CONTENT)]).toEqual([['1.1.0'], true]);
  // Nothing about this installation is said, not even which version it has.
  expect(seen.map(({ path }) => path)).toEqual([`${PAGE}${RELEASE_FILE}`, `${PAGE}${packName('1.1.0', SYSTEM)}`]);
  expect(JSON.stringify(seen.map(({ headers, body }) => [{ ...headers, host: '' }, body]))).not.toMatch(/1\.0\.0|win32|cookie|authorization/i);
});

const changed = Buffer.from(CONTENT);
changed[5] = 0;
it.each<[string, Files, string, RegExp]>([
  ['there is no signed file', {}, 'notLoaded', /404/],
  ['the pack is missing', { [`${PAGE}${RELEASE_FILE}`]: release()[`${PAGE}${RELEASE_FILE}`] ?? '' }, 'notLoaded', /404/],
  ['one byte of the pack is another one', { ...release(), [`${PAGE}${packName('1.1.0', SYSTEM)}`]: changed }, 'notSigned', /another one/],
  ['the pack is shorter', { ...release(), [`${PAGE}${packName('1.1.0', SYSTEM)}`]: CONTENT.subarray(1) }, 'notSigned', /another one/],
  ['the pack is longer', { ...release(), [`${PAGE}${packName('1.1.0', SYSTEM)}`]: Buffer.concat([CONTENT, CONTENT]) }, 'notLoaded', /./],
  ['an older release lies under the new number', { [`${PAGE}${RELEASE_FILE}`]: release('1.0.1')[`${PAGE}${RELEASE_FILE}`] ?? '' }, 'notSigned', /1\.0\.1/],
  ['somebody else has signed', { ...release(), [`${PAGE}${RELEASE_FILE}`]: signedRelease('1.1.0', [], () => 'AAAA') }, 'notSigned', /isn't signed/],
  ['it has nothing for this system', release('1.1.0', CONTENT, 'linux-x64'), 'notForThisSystem', /win32-x64/],
  ['the signed file is huge', { [`${PAGE}${RELEASE_FILE}`]: Buffer.alloc(200_000, 32) }, 'notLoaded', /./],
  ['it leads to another computer', { [`${PAGE}${RELEASE_FILE}`]: (response) => { response.writeHead(302, { location: 'http://127.0.0.1:1/other' }); response.end(); } }, 'notLoaded', /refused/],
  ['the line breaks off', { ...release(), [`${PAGE}${packName('1.1.0', SYSTEM)}`]: (response) => { response.writeHead(200, { 'content-length': CONTENT.length }); response.write(CONTENT.subarray(0, 100), () => { response.destroy(); }); } }, 'notLoaded', /./],
])('stops and leaves nothing behind if %s', async (_, files, trouble, said) => {
  const { made, folder, asked, over } = await installing(files);
  made.begin('1.1.0');
  expect(await over()).toEqual({ doing: null, failed: { version: '1.1.0', trouble, said: expect.stringMatching(said) } });
  expect([asked, existsSync(folder)]).toEqual([[], false]);
});

it('says why the program above did not want it, and can be tried again', async () => {
  const { made, folder, over, refuse, until } = await installing(release(), { failed: { version: '1.1.0', said: 'the change failed' } });
  // Of the time before this start.
  expect(made.state.failed).toEqual({ version: '1.1.0', trouble: 'notTaken', said: 'the change failed' });
  made.begin('1.1.0');
  expect(made.state.failed).toBeNull();
  await over();
  refuse('1.1.0', 'no space');
  expect([made.state, existsSync(folder)]).toEqual([{ doing: null, failed: { version: '1.1.0', trouble: 'notTaken', said: 'no space' } }, false]);
  made.begin('1.1.0');
  expect((await until(({ doing }) => doing?.step === 'installing')).failed).toBeNull();
});
it('says so if nobody is above', async () => {
  const { made, over } = await installing(release(), { answers: false });
  made.begin('1.1.0');
  expect((await over()).failed).toMatchObject({ trouble: 'notTaken' });
});
it('ends with the server in the middle of a download', async () => {
  const { made, until, asked } = await installing({ ...release(), [`${PAGE}${packName('1.1.0', SYSTEM)}`]: (response) => { response.writeHead(200, { 'content-length': CONTENT.length }); response.write(CONTENT.subarray(0, 8500)); } });
  made.begin('1.1.0');
  expect((await until(({ doing }) => (doing?.part ?? 0) > 0)).doing).toEqual({ version: '1.1.0', step: 'loading', part: 0.5 });
  await made.close();
  expect(asked).toEqual([]);
});
