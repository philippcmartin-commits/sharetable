import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve4, resolve6 } from 'node:dns/promises';
import { request } from 'node:https';
import { createServer } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { runProgram } from '../systems/run.ts';
import type { Server } from './prepare.ts';

const isFree = (port: number): Promise<boolean> => new Promise((resolve) => {
  const door = createServer();
  door.once('error', () => { resolve(false); });
  door.listen(port, () => { door.close(() => { resolve(true); }); });
});
/** Asks this server itself, whatever the names on the internet say, but with the certificate of the address. null: it answers. */
const problemAt = (host: string, isOwnCertificate: boolean): Promise<string | null> => new Promise((resolve) => {
  const asked = request({ host: '127.0.0.1', port: 443, servername: host, path: '/api/v1/setup', headers: { host }, rejectUnauthorized: !isOwnCertificate, timeout: 5000 }, (answer) => {
    answer.resume();
    answer.on('end', () => { resolve(answer.statusCode === 200 ? null : `it answers with ${answer.statusCode ?? 'nothing'}`); });
  });
  asked.on('timeout', () => { asked.destroy(new Error('it takes too long')); });
  asked.on('error', (error) => { resolve(error.message); });
  asked.end();
});

/** This computer, for whoever is its administrator. */
export const realServer = (release: string, isYes: boolean): Server => ({
  run: runProgram, isRoot: process.getuid?.() === 0, caddyFolder: '/etc/caddy', isFree, problemAt,
  addresses: () => Object.values(networkInterfaces()).flatMap((all) => all ?? []).filter((one) => !one.internal).map((one) => one.address),
  async leadsTo(host) { return (await Promise.all([resolve4(host), resolve6(host)].map((all) => all.catch(() => [] as string[])))).flat(); },
  handOver() {
    const folder = mkdtempSync('/opt/toastable-setup-');
    cpSync(release, join(folder, 'program'), { recursive: true });
    execFileSync('chmod', ['-R', 'a+rX,go-w', folder]);
    return { folder: join(folder, 'program'), takeAway: () => { rmSync(folder, { recursive: true, force: true }); } };
  },
  say: (line) => { console.log(line); },
  async ask(question) {
    if (isYes) return true;
    // Without somebody at the keyboard there is no yes.
    if (!process.stdin.isTTY) return false;
    const typing = createInterface({ input: process.stdin, output: process.stdout });
    try { return /^y(es)?$/i.test((await typing.question(`${question} [y/N] `)).trim()); } finally { typing.close(); }
  },
  wait: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
});
