// Says what this computer still needs to work on ShareTable. Plain JavaScript without packages, so that it also runs with an old Node and before anything is installed.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statfsSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
/** As one line, because on Windows pnpm is a script that only a shell can start. Only fixed words come here. */
const run = (line) => { const { status, stdout } = spawnSync(line, { encoding: 'utf8', shell: true, cwd: root }); return status === 0 ? stdout.trim() : null; };
const portIsFree = (port) => new Promise((resolve) => { const server = createServer(); server.once('error', () => { resolve(false); }); server.listen(port, '127.0.0.1', () => { server.close(() => { resolve(true); }); }); });
const browsers = {
  win32: ['ProgramFiles', 'ProgramFiles(x86)', 'LocalAppData'].flatMap((name) => ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].map((path) => `${process.env[name]}/${path}`)),
  darwin: ['/Applications/Google Chrome.app', '/Applications/Microsoft Edge.app'],
  linux: ['/opt/google/chrome/chrome', '/opt/microsoft/msedge/msedge'],
}[process.platform] ?? [];

const { packageManager } = JSON.parse(readFileSync(`${root}package.json`, 'utf8'));
const pnpm = run('pnpm --version');
const freeGb = statfsSync(root).bavail * statfsSync(root).bsize / 1e9;
const isInstalled = existsSync(`${root}node_modules/.modules.yaml`);
/** `needed`: false is only a hint. `fix`: a command or a sentence, only for what isn't there. */
const found = [
  { name: 'node', ok: Number.parseInt(process.versions.node, 10) >= 26, needed: true, is: process.versions.node, fix: 'Install Node 26 from https://nodejs.org, or put it first in PATH for this terminal' },
  { name: 'pnpm', ok: pnpm !== null, needed: true, is: pnpm ?? 'missing', fix: `npm install --global ${packageManager}` },
  { name: 'packages', ok: isInstalled, needed: true, is: isInstalled ? 'installed' : 'missing', fix: 'pnpm install --frozen-lockfile --ignore-scripts' },
  { name: 'app', ok: existsSync(`${root}packages/web/dist/index.html`), needed: true, is: existsSync(`${root}packages/web/dist/index.html`) ? 'built' : 'not built', fix: 'node node_modules/vite/bin/vite.js build packages/web' },
  { name: 'git', ok: run('git rev-parse --is-inside-work-tree') === 'true', needed: false, is: 'the checks ask Git which files belong to the project', fix: 'git init' },
  { name: 'browser', ok: browsers.some((path) => existsSync(path)), needed: false, is: 'Chrome or Edge, for the tests in a real browser', fix: 'Install Chrome or Edge, or leave out tools/check-flows.ts' },
  { name: 'port', ok: await portIsFree(4300), needed: false, is: '4300, where the server listens at first', fix: 'Something runs there already, perhaps ShareTable itself. Take another one with --port' },
  { name: 'space', ok: freeGb >= 2, needed: false, is: `${freeGb.toFixed(1)} GB free`, fix: 'Make room: packages, builds and tests take about 1 GB' },
].map((one) => ({ ...one, fix: one.ok ? null : one.fix }));
const isReady = found.every(({ ok, needed }) => ok || !needed);
if (process.argv.includes('--json')) console.log(JSON.stringify({ ready: isReady, system: `${process.platform}-${process.arch}`, found }, null, 2));
else {
  for (const { name, ok, needed, is, fix } of found) console.log(`${ok ? 'ok     ' : needed ? 'MISSING' : 'hint   '} ${name.padEnd(9)} ${is}${ok ? '' : `\n                  ${fix}`}`);
  console.log(isReady ? '\nReady. Next: node tools/browser/demo.ts' : '\nDo what stands under MISSING, from top to bottom, and run this again.');
}
if (!isReady) process.exitCode = 1;
