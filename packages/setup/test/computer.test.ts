import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { X509Certificate } from 'node:crypto';
import { expect, it } from 'vitest';
import { makeAuthority } from '../../server/src/network/certificates.ts';
import { Place } from '../src/place.ts';
import type { Run } from '../src/systems/run.ts';
import { desktopFile, linuxComputer, macComputer } from '../src/systems/unixComputer.ts';
import { windowsComputer } from '../src/systems/windowsComputer.ts';
import { folder } from './world.ts';

const { certificate } = makeAuthority(['studio-pc', 'localhost'], new Date());

/** In place of the programs of the system: writes down what would run. Nothing here ever runs. */
function watched(codes: Record<string, number> = {}) {
  const ran: string[][] = [];
  const files: string[] = [];
  const run: Run = (program, args) => {
    const name = program.replace(/^.*[\\/]/, '');
    ran.push([name, ...args]);
    for (const one of args) if (one.endsWith('.crt') && existsSync(one)) files.push(readFileSync(one, 'utf8'));
    return Promise.resolve({ code: codes[`${name} ${args[0] ?? ''}`] ?? codes[name] ?? 0, said: '' });
  };
  return { run, ran, files };
}
function withLauncher(): Place {
  const place = new Place(folder());
  writeFileSync(place.launcher, '');
  return place;
}

it('Windows: the firewall is opened by the small program with nothing but a number, once', async () => {
  const place = withLauncher();
  const closed = watched({ 'netsh.exe': 1 });
  expect(await windowsComputer(closed.run).openFirewall(4343, place)).toBe('done');
  expect(closed.ran).toEqual([['netsh.exe', 'advfirewall', 'firewall', 'show', 'rule', 'name=ShareTable-4343'], ['ShareTable.exe', 'firewall-open', '4343']]);
  const open = watched();
  expect(await windowsComputer(open.run).openFirewall(4343, place)).toBe('done');
  expect(open.ran).toHaveLength(1);
  expect(await windowsComputer(open.run).closeFirewall(4343, place)).toBe('done');
  expect(open.ran.at(-1)).toEqual(['ShareTable.exe', 'firewall-close', '4343']);
  expect(await windowsComputer(closed.run).closeFirewall(4343, place)).toBe('done');
  expect(await windowsComputer(watched({ 'netsh.exe': 1, 'ShareTable.exe': 2 }).run).openFirewall(4343, place)).toBe('refused');
  expect(await windowsComputer(closed.run).openFirewall(4343, new Place(folder()))).toBe('byHand');
});
it.each([0, 80, 1023, 65_536, 4343.5, Number.NaN, '4343 & calc' as unknown as number])('no system takes %s for a port', async (port) => {
  const { run, ran } = watched();
  await expect((async () => windowsComputer(run).openFirewall(port, withLauncher()))()).rejects.toThrow('not a port');
  await expect(windowsComputer(run).firewallByHand(port)).rejects.toThrow('not a port');
  expect(ran).toEqual([]);
});

it('Windows: the certificate goes to this account only, and comes out again by its own number', async () => {
  const { run, ran, files } = watched();
  expect(await windowsComputer(run).trust(certificate)).toBe('done');
  const [trusted] = ran;
  expect(trusted?.slice(0, 4)).toEqual(['certutil.exe', '-user', '-addstore', 'Root']);
  expect(files).toEqual([certificate]);
  // The file is gone afterwards.
  expect(existsSync(trusted?.[4] ?? '')).toBe(false);
  expect(await windowsComputer(run).distrust(certificate)).toBe('done');
  expect(ran.at(-1)).toEqual(['certutil.exe', '-user', '-delstore', 'Root', new X509Certificate(certificate).fingerprint.replaceAll(':', '')]);
  expect(windowsComputer(run).distrustByHand(certificate)).toBe(ran.at(-1)?.join(' ').replace('.exe', ''));
  expect(await windowsComputer(watched({ 'certutil.exe': 1 }).run).trust(certificate)).toBe('refused');
});
it('Windows: the menu and links lead to the small program, for this account only', async () => {
  const { run, ran } = watched();
  const place = withLauncher();
  await windowsComputer(run).addToMenu(place);
  expect(ran[0]?.slice(0, 2)).toEqual(['ShareTable.exe', 'link']);
  expect(ran[0]?.[2]).toMatch(/Start Menu.Programs.ShareTable\.lnk$/);
  expect(ran.at(-1)).toEqual(['reg.exe', 'add', 'HKCU\\Software\\Classes\\sharetable\\shell\\open\\command', '/ve', '/d', `"${place.launcher}" "%1"`, '/f']);
  const listed = Object.fromEntries(ran.filter(([, , key]) => key === 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ShareTable').map(([, , , , name = '', ...rest]) => [name, rest[rest.indexOf('/d') + 1]]));
  expect(listed).toMatchObject({ DisplayName: 'ShareTable', InstallLocation: place.folder, UninstallString: `"${place.launcher}" remove`, NoModify: '1' });
  expect(ran.slice(1).every(([, , key]) => key?.startsWith('HKCU\\'))).toBe(true);
});

it('Windows: takes the menu away only if it leads to this one', async () => {
  const place = withLauncher();
  // Not with a yes: then it would delete the link in the menu of whoever runs this test.
  const { run, ran } = watched({ 'reg.exe query': 1 });
  await windowsComputer(run).removeFromMenu(place);
  expect(ran).toEqual([['reg.exe', 'query', 'HKCU\\Software\\Classes\\sharetable\\shell\\open\\command', '/f', `"${place.launcher}" "%1"`, '/d', '/e']]);
});

it('Mac: the certificate counts for connections only', async () => {
  const { run, ran } = watched();
  expect(await macComputer(run).trust(certificate)).toBe('done');
  expect(ran[0]?.slice(0, 7)).toEqual(['security', 'add-trusted-cert', '-r', 'trustRoot', '-p', 'ssl', '-k']);
});
it('Linux: says what it can not do', async () => {
  const { run, ran } = watched();
  const linux = linuxComputer(run);
  expect([await linux.trust(certificate), await linux.openFirewall(4343, withLauncher())]).toEqual(['byHand', 'byHand']);
  expect(ran).toEqual([]);
  expect(desktopFile({ command: '/home/a "b" 5% $HOME\\`x`/sharetable' })).toContain('Exec="/home/a \\\\"b\\\\" 5%% \\\\$HOME\\\\\\\\\\\\`x\\\\`/sharetable" open %u\n');
});
