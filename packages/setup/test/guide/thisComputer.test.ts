import { describe, expect, it } from 'vitest';
import { faultIn, faultText } from '../../../shared/src/reports/fault.ts';
import { SECRETS, secretsIn } from '../../../shared/test/reports/secrets.ts';
import { systemName, thisComputer, withoutNames } from '../../src/guide/thisComputer.ts';

const { account, person, computer, mac, folder } = SECRETS;
/** The usual home, and one that lies somewhere else. */
const HOMES = {
  win32: { host: computer, homes: [`C:\\Users\\${account}`, `C:\\Users\\${person}`, `D:\\Homes\\${account}`, `\\\\files\\homes\\${account}`], sep: '\\', number: '10.0.26200' },
  darwin: { host: mac, homes: [`/Users/${account}`, `/Users/${person}`, `/Volumes/Big Disk/${account}`], sep: '/', number: '25.1.0' },
  linux: { host: mac, homes: [`/home/${account}`, `/srv/homes/${account}`, `/${account}`], sep: '/', number: '6.8.0' },
} as const;

describe.each(Object.entries(HOMES))('on %s', (platform, { host, homes, sep, number }) => {
  it.each(homes)('nothing is left of the home %s', (home) => {
    const program = [home, folder, 'versions', '0.3.0', 'server.js'].join(sep);
    const file = `file://${sep === '/' ? '' : '/'}${encodeURI(program.replaceAll('\\', '/'))}`;
    for (const said of [`EACCES: permission denied, open '${home}${sep}a.db'`, `${home} is missing`, `Cannot open ${home}${sep}data`, `connect ECONNREFUSED ${host}:4343`, `${account}@${host}: failed`, `the home of ${account} on ${host}`, `Failed to load ${file}`]) {
      const text = faultText(withoutNames(faultIn(`TypeError: ${said}\n    at run (${program}:12:34)\n    at ${file}:5:6`), { home, user: account, host }));
      expect(secretsIn(text), said).toEqual([]);
      expect(text).toContain('\n  at server.js:12:34\n  at server.js:5:6');
    }
  });
  it('an account or a computer that is called like a common word is left out as well', () => {
    const fault = faultIn('The server ended. Cannot open data, data: file is missing (data)');
    expect(fault.message).toBe('The server ended. Cannot open data, data: file is missing (data)');
    const said = (user: string, home: string, name: string): string => withoutNames(fault, { user, home, host: name }).message;
    expect(said('Data', homes[0], host)).toBe('The server ended. Cannot open …, …: file is missing (…)');
    expect(said('', [homes[0], '..', 'Open file'].join(sep), host)).toBe('The server ended. Cannot … data, data: … is missing (data)');
    expect(said('', '', 'SERVER.local')).toBe('The … ended. Cannot open data, data: file is missing (data)');
    expect(said('', '', '')).toBe(fault.message);
  });
  it('the system has a name and a number, and no other word', () => {
    const name = systemName({ platform, number: `${number}-${host}`, processor: 'arm64', home: homes[0], user: account, host });
    expect(name).toBe({ win32: 'Windows 11 (10.0.26200, arm64)', darwin: 'Mac (Darwin 25.1.0, arm64)', linux: 'Linux (6.8.0, arm64)' }[platform]);
  });
});

it('tells Windows 10 from 11, and says nothing about what it doesn’t know', () => {
  const given = { ...thisComputer(), processor: 'x64' };
  expect(systemName({ ...given, platform: 'win32', number: '10.0.19045' })).toBe('Windows 10 (10.0.19045, x64)');
  expect(systemName({ ...given, platform: person, number: person })).toBe('unknown');
  expect(systemName({ ...given, platform: 'linux', number: person })).toBe('Linux (unknown, x64)');
});
it('knows the real names of this computer, whatever system it has', () => {
  const { home, user, host } = thisComputer();
  expect([home, user, host].every((name) => name !== '')).toBe(true);
  expect(withoutNames({ kind: 'Error', code: null, message: `a ${user} b ${host}`, places: [] }, { home, user, host }).message).toBe('a … b …');
});
