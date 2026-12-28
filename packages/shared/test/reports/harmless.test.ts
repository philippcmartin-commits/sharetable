import { describe, expect, it } from 'vitest';
import { faultIn, faultOf, faultText } from '../../src/reports/fault.ts';
import { harmlessText } from '../../src/reports/harmless.ts';
import { SECRETS, secretsIn } from './secrets.ts';

const all = Object.values(SECRETS);
/** The ways in which a value gets into a message, with and without quotes. */
const AROUND: readonly ((secret: string) => string)[] = [
  (s) => s, (s) => `Cannot read properties of undefined (reading '${s}')`, (s) => `Unexpected token 'x', "${s}" is not valid JSON`, (s) => `Unexpected token 'x', ..."${s}\nmore of ${s}"... is not valid JSON`,
  (s) => `There is no table ${s} in this base`, (s) => `There is no table “${s}”.`, (s) => `„${s}“ fehlt`, (s) => `Le champ « ${s} » manque`, (s) => `password=${s}`, (s) => `password: ${s}, try again`, (s) => `{"name":"${s}"}`,
  (s) => `no such column: ${s}`, (s) => `ENOENT: no such file or directory, open 'C:\\Users\\${s}\\ShareTable data\\sharetable.db'`, (s) => `C:\\Users\\${s}\\my file\\open is not a folder`, (s) => `\\\\${s}\\share\\data`, (s) => `/home/${s}/data is missing`,
  (s) => `connect ECONNREFUSED http://${s}/api`, (s) => `connect ECONNREFUSED ${s}:${s}`, (s) => `Create the first admin at http://localhost:4300/setup#${s}\nor type this code there: ${s}`, (s) => `the code ${s}`, (s) => `ended with ${s}`,
  (s) => `(${s})`, (s) => `[${s}]`, (s) => `${s}.map is not a function`, (s) => `it isn't "${s} and '${s}' or ${s}`, (s) => `\`${s}\``, (s) => `a\t${s}\u00a0${s}`, (s) => `${s}Error: failed`, (s) => `http://x/files/${s}.js failed`,
  (s) => `EACCES: permission denied, mkdir '/Users/${s}/Library'`, (s) => `EACCES: permission denied, open /Users/${s}/sharetable-data/a.db`, (s) => `/srv/homes/${s} is missing`, (s) => `~/${s}/data failed`, (s) => `file:///home/${s}/x failed`,
  (s) => `getaddrinfo ENOTFOUND ${s}.local`, (s) => `systemctl --user enable ${s}.service did not work: Failed to connect to ${s}`,
];

describe('an error message', () => {
  it.each(AROUND.map((put): [string, (secret: string) => string] => [put('…'), put]))('gives nothing away in %j', (_, put) => {
    for (const secret of all) {
      expect(secretsIn(harmlessText(put(secret))), put(secret)).toEqual([]);
      const error = new TypeError(put(secret));
      expect(secretsIn(faultText(faultOf(error))), put(secret)).toEqual([]);
      expect(secretsIn(faultText(faultIn(`${put(secret)}\n    at ${secret} (C:\\Users\\${secret}\\x.js:1:2)`))), put(secret)).toEqual([]);
    }
  });
  it.each([
    ['Cannot read properties of undefined (reading \'map\')', 'Cannot read properties of undefined (reading ….map)'], ['e.forEach is not a function', '….forEach is not a function'],
    ['UNIQUE constraint failed: users.email', 'UNIQUE constraint failed: …'], ['database disk image is malformed', 'database disk image is malformed'], ['disk I/O error', 'disk I/O error'],
    ['EBUSY: resource busy or locked, unlink \'C:\\x\'', 'EBUSY: resource busy or locked, …'], ['ShareTable doesn\'t start: It ended with the code 3221225477', 'ShareTable doesn\'t start: It ended with the code … (code 3221225477)'],
    ['Minified React error #31; visit https://react.dev/errors/31?args[]=object%20with%20keys%20%7BSalaries%7D for the full message', 'Minified React error …; … for the full message (error #31)'],
    ['Failed to fetch dynamically imported module: http://studio-pc:4343/files/App-D3k_x9Za.js', 'Failed to fetch dynamically imported module: files/App-D3k_x9Za.js'],
  ])('still says what happened: %s', (message, said) => { expect(harmlessText(message)).toBe(said); });
  it('leaves out what stands in quotes or in a path even if all of its words are known', () => {
    for (const put of [(s: string) => `There is no table "${s}" here`, (s: string) => `No '${s}'`, (s: string) => `“${s}” is missing`, (s: string) => `open C:\\${s}\\file`, (s: string) => `open /${s}/file`]) expect(harmlessText(put('open data'))).not.toMatch(/data/);
  });
  it('is cut', () => { expect(harmlessText('failed '.repeat(900)).length).toBeLessThan(310); });
});

describe('an error', () => {
  const stackOf = (...lines: string[]): Error => Object.assign(new TypeError('x is not a function'), { stack: ['TypeError: x is not a function', ...lines].join('\n') });
  it('says where in the code it happened, and nothing of what stands before the file', () => {
    expect(faultOf(stackOf(
      '    at Salaries.nine-slow-trains (file:///C:/Users/Mira%20Okafor/AppData/Local/Programs/ShareTable/versions/0.3.0/manage.js:812:19)', '    at async C:\\Users\\Mira Okafor\\Programs\\versions\\0.3.0\\server.js:1:2',
      '    at C:\\Users\\Mira Okafor\\ShareTable\\packages\\setup\\src\\guide\\home.ts:7:1', '    at node:internal/process/task_queues:105:5', '    at Mira (C:\\Users\\Mira\\Salaries.js:3:4)', '    at open (/Users/Mira Okafor/.local/lib/sharetable/versions/0.3.0/server.js:4:5)', '    at /srv/homes/mira/x/manage.js:6:7', '    at Bonus (http://192.168.7.23/files/Bonus.js:3:4)',
      'Bonus@http://tables.kiteworks.example:4399/files/App-D3k_x9Za.js:1:48213', 'https://tables.kiteworks.example/files/Home-aaaabbbb.js:2:3', '    at x (http://a.example/Salaries/files/App-D3k_x9Za.js:1:4)', '    at x (chrome-extension://abc/files/App-D3k_x9Za.js:1:4)',
    )).places).toEqual(['manage.js:812:19', 'server.js:1:2', 'packages/setup/src/guide/home.ts:7:1', 'node:internal/process/task_queues:105:5', '…', 'server.js:4:5', 'manage.js:6:7', '…', 'files/App-D3k_x9Za.js:1:48213', 'files/Home-aaaabbbb.js:2:3', '…']);
  });
  it('has a kind and a code only if they are known', () => {
    for (const secret of all) {
      const error = Object.assign(new Error('failed'), { name: secret, code: secret, cause: secret, path: secret, [secret]: secret, stack: `${secret}: failed` });
      expect(faultOf(error)).toEqual({ kind: 'Error', code: null, message: 'failed', places: [] });
      expect(secretsIn(faultText(faultOf({ message: secret }))) .concat(secretsIn(faultText(faultOf(secret))))).toEqual([]);
    }
    expect(faultText(faultOf(Object.assign(new RangeError('Invalid array length'), { code: 'ENOSPC', stack: '' })))).toBe('RangeError ENOSPC: Invalid array length');
  });
  it('of a request keeps its code and not its words, which are for the person', () => {
    const error = Object.assign(new Error('There is no table'), { name: 'ApiError', code: 'conflict', stack: '' });
    expect(faultText(faultOf(error))).toBe('ApiError conflict');
  });
  it('is found in a log', () => {
    expect(faultText(faultIn('SqliteError: no such table: Salaries\n    at open (C:\\Users\\Mira Okafor\\x\\server.js:10:2)\n  code: \'ERR_SQLITE_ERROR\''))).toBe('SqliteError ERR_SQLITE_ERROR: SqliteError: no such table: … code: …\n  at server.js:10:2');
  });
});
