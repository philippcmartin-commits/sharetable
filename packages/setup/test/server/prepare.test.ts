import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { hostOf, prepareServer } from '../../src/server/prepare.ts';
import type { Server, Wish } from '../../src/server/prepare.ts';
import { folder } from '../world.ts';

const WISH: Wish = { host: 'tables.example.com', port: 4343, isOwnCertificate: false };
interface Made { root?: boolean; account?: boolean; caddy?: boolean; package?: boolean; accepts?: boolean; free?: boolean; yes?: boolean; leads?: string[]; install?: string; answersAfter?: number; ufw?: boolean; code?: boolean; caddyfile?: string }

/** A server that is made up: it remembers what it was asked for. */
function madeUp({ root = true, account = false, caddy = false, package: hasPackage = true, accepts = true, free = true, yes = true, leads = ['203.0.113.7'], install = '', answersAfter = 0, ufw = false, code = true, caddyfile }: Made = {}) {
  const caddyFolder = join(folder(), 'caddy');
  mkdirSync(caddyFolder);
  if (caddyfile !== undefined) writeFileSync(join(caddyFolder, 'Caddyfile'), caddyfile);
  const [asked, said]: [string[], string[]] = [[], []];
  let [hasAccount, hasCaddy, tries, starts, isHandedOver] = [account, caddy, 0, 0, false];
  const good = (text = '') => ({ code: 0, said: text });
  const bad = (text = '') => ({ code: 1, said: text });
  const answer = (line: string): { code: number; said: string } => {
    if (line === 'systemctl --version') return good();
    if (line === 'id -u toastable') return hasAccount ? good('1001') : bad();
    if (line.startsWith('useradd')) { hasAccount = true; return good(); }
    if (line === 'caddy version') return hasCaddy ? good('2.6') : bad();
    if (line === 'dnf --version' || line === 'firewall-cmd --state') return bad();
    if (line.includes('apt-get install')) { hasCaddy = hasPackage; return hasPackage ? good() : bad('no such package'); }
    if (line.startsWith('caddy validate')) return accepts ? good() : bad('ambiguous site definition');
    if (line.startsWith('ss ')) return good('LISTEN 0 511 *:80 *:* users:(("lighttpd",pid=812,fd=4))');
    if (line === 'ufw status') return ufw ? good('Status: active\n') : good('Status: inactive');
    if (line.endsWith('show-environment')) { starts += 1; return starts < 3 ? bad('Failed to connect to bus') : good(); }
    if (line.endsWith('manage.js install')) return install === '' ? good() : bad(install);
    if (line.endsWith('toastable status')) return good(code ? 'Toastable runs at http://localhost:4300\nmake the first one at http://localhost:4300/setup#the-code_1' : 'Toastable runs');
    return good();
  };
  const server: Server = {
    isRoot: root, caddyFolder, addresses: () => ['203.0.113.7', '2001:db8::7'], leadsTo: () => Promise.resolve(leads), isFree: () => Promise.resolve(free), wait: () => Promise.resolve(),
    run: (program, args) => {
      const line = [program, ...args].join(' ').replace(/^runuser -u toastable -- env -i .* XDG_RUNTIME_DIR=\/run\/user\/1001 /, 'as toastable: ');
      asked.push(line);
      return Promise.resolve(answer(line));
    },
    handOver: () => { isHandedOver = true; return { folder: '/opt/x/program', takeAway: () => { isHandedOver = false; } }; },
    problemAt: () => { tries += 1; return Promise.resolve(tries > answersAfter ? null : 'no certificate yet'); },
    ask: () => Promise.resolve(yes), say: (line) => { said.push(line); },
  };
  const file = (name: string): string | null => (existsSync(join(caddyFolder, name)) ? readFileSync(join(caddyFolder, name), 'utf8') : null);
  return { server, asked, text: () => said.join('\n'), file, files: () => readdirSync(caddyFolder), isHandedOver: () => isHandedOver, tries: () => tries };
}
const changing = (asked: readonly string[]): string[] => asked.filter((line) => /useradd|enable|install|open-for-proxy|reload|allow/.test(line));

it('prepares an empty server, and shows the code for the first admin', async () => {
  const { server, asked, text, file, isHandedOver } = madeUp({ answersAfter: 3, ufw: true });
  expect(await prepareServer(server, WISH)).toBe(true);
  expect(changing(asked)).toEqual([
    'useradd --create-home --home-dir /home/toastable --shell /usr/sbin/nologin --user-group toastable', 'loginctl enable-linger toastable',
    'as toastable: /opt/x/program/node /opt/x/program/manage.js install',
    'as toastable: /home/toastable/.local/lib/toastable/toastable open-for-proxy https://tables.example.com --door-port 4343',
    'env DEBIAN_FRONTEND=noninteractive apt-get install --yes caddy', 'systemctl enable caddy', 'systemctl reload-or-restart caddy', 'ufw allow 80/tcp', 'ufw allow 443/tcp',
  ]);
  expect(file('Caddyfile')).toBe('\nimport toastable.caddy\n');
  expect(file('toastable.caddy')).toContain('tables.example.com {\n\treverse_proxy 127.0.0.1:4343\n}\n');
  expect(text()).toContain('https://tables.example.com/setup#the-code_1');
  expect([text().includes('Careful'), isHandedOver()]).toEqual([false, false]);
});
it('done again, it updates and writes nothing twice; an admin that is there needs no code', async () => {
  const { server, asked, text, file, files } = madeUp({ account: true, caddy: true, free: false, install: 'Version 1.0.0 is installed already. If something of it is damaged, use repair', code: false, caddyfile: 'other.example.com {\n\trespond hi\n}' });
  for (let time = 1; time <= 2; time += 1) expect(await prepareServer(server, WISH)).toBe(true);
  expect(file('Caddyfile')).toBe('other.example.com {\n\trespond hi\n}\n\nimport toastable.caddy\n');
  expect(files().sort()).toEqual(['Caddyfile', 'Caddyfile.before-toastable', 'toastable.caddy']);
  expect(asked.some((line) => /useradd|apt-get/.test(line))).toBe(false);
  expect(text()).toContain('It has an admin already.');
});
it('changes nothing without a yes, without the administrator, or where another program has the ports', async () => {
  const no = madeUp({ yes: false, leads: [] });
  expect(await prepareServer(no.server, WISH)).toBe(false);
  expect(no.text()).toMatch(/leads nowhere yet[\s\S]*Nothing was changed/);
  const [person, taken] = [madeUp({ root: false }), madeUp({ free: false })];
  await expect(prepareServer(person.server, WISH)).rejects.toThrow('sudo');
  await expect(prepareServer(taken.server, WISH)).rejects.toThrow('Another program on this server uses port 80, lighttpd.');
  for (const { asked, files } of [no, person, taken]) expect([changing(asked), files()]).toEqual([[], []]);
});
it('gives Caddy its old settings back if it doesn’t accept the new ones', async () => {
  const caddyfile = 'tables.example.com {\n\trespond hi\n}\n';
  const { server, asked, file, isHandedOver } = madeUp({ caddy: true, accepts: false, caddyfile });
  await expect(prepareServer(server, WISH)).rejects.toThrow('ambiguous site definition');
  expect([file('Caddyfile'), file('toastable.caddy'), isHandedOver()]).toEqual([caddyfile, '', false]);
  expect(asked.some((line) => line.includes('reload'))).toBe(false);
});
it('says what to do where Caddy or the certificate is missing, and takes its folder away after a failure', async () => {
  const bare = madeUp({ package: false });
  await expect(prepareServer(bare.server, WISH)).rejects.toThrow('https://caddyserver.com/docs/install');
  const early = madeUp({ answersAfter: 1000, leads: ['198.51.100.9'] });
  expect(await prepareServer(early.server, WISH)).toBe(false);
  expect(early.text()).toMatch(/leads to 198\.51\.100\.9[\s\S]*no certificate yet[\s\S]*type the same command again/);
  expect([early.text().includes('the-code'), early.tries()]).toEqual([false, 60]);
  const broken = madeUp({ install: 'The disk is full' });
  await expect(prepareServer(broken.server, WISH)).rejects.toThrow('The disk is full');
  expect(broken.isHandedOver()).toBe(false);
});
it('knows an address from everything else', () => {
  expect(['tables.example.com', 'HTTPS://Tables.Example.com/x', 'example.co.uk.'].map(hostOf)).toEqual(['tables.example.com', 'tables.example.com', 'example.co.uk']);
  for (const typed of ['', 'localhost', '10.0.0.1', '[::1]', 'a_b.example.com', 'x.example.com {\n}', '`id`.example.com', `${'a.'.repeat(130)}com`]) expect([typed, hostOf(typed)]).toEqual([typed, null]);
});
