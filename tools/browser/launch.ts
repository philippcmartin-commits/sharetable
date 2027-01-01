import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { start } from '../../packages/server/src/app/start.ts';
import type { Running, StartOptions } from '../../packages/server/src/app/start.ts';

export type Launched = Pick<Running, 'url' | 'setupCode' | 'stop'>;
/** Starts a server on this data folder. */
export type Launch = (data: string, port?: number) => Promise<Launched>;

/** Never the real network: a server for a test listens on this computer only, whatever its settings say. */
const network = { everywhere: '127.0.0.1', hosts: () => ({ names: ['studio-pc', 'localhost'], addresses: ['192.168.7.7'] }) };
/** Nor the real GitHub, though a new installation looks there for newer versions. */
const NOBODY = { addresses: { api: 'https://nowhere.invalid', files: 'https://nowhere.invalid', web: { hosts: [] } } };
/** In this process, from the source. The key as plain text: it belongs to invented data, and protecting it takes about a second. */
export const fromSource = (appFolder: string, more: Partial<StartOptions> = {}): Launch => (data, port = 0) => start({ data, port, appFolder, network, key: { protection: null }, updates: NOBODY, ...more });

/** The way people start it: a program of its own, out of the folder that `tools/build/program.ts` made. */
export const fromFolder = (program: string): Launch => async (data, wanted = 0) => {
  const port = wanted || await freePort();
  const keyFile = `${data}.key`;
  writeFileSync(keyFile, randomBytes(32).toString('base64'));
  const child = spawn(process.execPath, [join(program, 'server.js'), 'start', '--data', data, '--port', String(port)], { env: { ...process.env, TOASTABLE_KEY_FILE: keyFile }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const ended = once(child, 'exit');
  // Also if whoever started it ends in the middle.
  process.once('exit', () => { child.kill(); });
  let said = '';
  const url = `http://localhost:${port}`;
  const isReady = new Promise<void>((resolve, reject) => {
    const hear = (text: Buffer): void => { said += String(text); if (/type this code there: \S+/.test(said)) resolve(); };
    child.stdout.on('data', hear);
    child.stderr.on('data', hear);
    void ended.then(() => { reject(new Error(`The program ended: ${said}`)); });
  });
  await isReady;
  return { url, setupCode: /type this code there: (\S+)/.exec(said)?.[1] ?? null, stop: async () => { child.kill(); await ended; } };
};
export async function freePort(): Promise<number> {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
}
