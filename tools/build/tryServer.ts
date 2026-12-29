import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { request } from 'node:https';
import { resolve } from 'node:path';

/**
 * Prepares the computer it runs on as a rented server, with the setup file that `release.ts` made: `node tools/build/tryServer.ts Toastable-Setup.run`.
 * It installs Caddy and makes an account, so it only runs on a Linux of GitHub. Only the certificate is another one, because no address leads there.
 */
if (process.env['GITHUB_ACTIONS'] !== 'true' || process.platform !== 'linux') throw new Error('This changes the computer. It only runs on a Linux of GitHub');
const [file] = process.argv.slice(2);
if (file === undefined) throw new Error('Say which file: node tools/build/tryServer.ts <file>');

const HOST = 'tables.example.test';
const prepare = (): string => {
  const { status, stdout, stderr } = spawnSync('sudo', ['sh', resolve(file), 'server', HOST, '--yes', '--own-certificate'], { encoding: 'utf8' });
  console.log(`${stdout}${stderr}`);
  assert.equal(status, 0, 'The server is prepared');
  return stdout;
};
const sudo = (...args: string[]): string => spawnSync('sudo', args, { encoding: 'utf8' }).stdout.trim();
/** As a browser elsewhere, only that no name on the internet leads here. */
const open = (path: string): Promise<{ status: number | undefined; text: string }> => new Promise((done, failed) => {
  request({ host: '127.0.0.1', port: 443, servername: HOST, headers: { host: HOST }, path, rejectUnauthorized: false }, (answer) => {
    let text = '';
    answer.on('data', (part: Buffer) => { text += String(part); }).on('end', () => { done({ status: answer.statusCode, text }); });
  }).on('error', failed).end();
});

const said = prepare();
assert.match(said, new RegExp(`https://${HOST.replaceAll('.', '\\.')}/setup#[\\w-]+`), 'It shows the code for the first admin');
assert.equal((await open('/api/v1/setup')).status, 200);
assert.match((await open('/')).text, /<title>Toastable<\/title>/);
assert.equal(sudo('stat', '-c', '%U', '/home/toastable/toastable-data'), 'toastable', 'The tables belong to the account');
assert.equal(sudo('sh', '-c', 'ps -o user= -p "$(pgrep -f versions/.*/server.js | head -1)"'), 'toastable', 'It runs without the rights of the administrator');
assert.equal(sudo('sh', '-c', 'ls -d /opt/toastable-setup-* 2>/dev/null | wc -l'), '0', 'Nothing of the setup is left');
assert.match(prepare(), /This version is there already[\s\S]*Toastable is there/, 'Doing it again is no harm');
assert.equal(sudo('grep', '-c', 'import toastable.caddy', '/etc/caddy/Caddyfile'), '1');
console.log('ok');
