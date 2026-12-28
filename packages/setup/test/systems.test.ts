import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { isSameCommand } from '../src/systems/system.ts';
import { agentFile, commandInAgent, commandInUnit, linux, unitFile } from '../src/systems/unix.ts';
import { commandInTask, taskXml, windows } from '../src/systems/windows.ts';
import { folder } from './world.ts';

const HARD = 'C:\\Users\\Zoë & "Co" <1>\\100% $HOME\\ShareTable.cmd';

test('paths can not become anything else in the files of the systems', () => {
  const xml = taskXml(HARD, 'PC\\Zoë & Co');
  expect(xml).toContain('<UserId>PC\\Zoë &#38; Co</UserId>');
  expect(xml).toContain('--headless &#34;C:\\Users\\Zoë &#38; &#34;Co&#34; &#60;1&#62;\\100% $HOME\\ShareTable.cmd&#34; run</Arguments>');
  expect(agentFile('ShareTable', '/Users/a & <b>/sharetable')).toContain('<string>/Users/a &#38; &#60;b&#62;/sharetable</string>');
  expect(unitFile('/home/a "b" 5% $HOME\\/sharetable')).toContain('ExecStart="/home/a \\"b\\" 5%% $$HOME\\\\/sharetable" run');
  expect(unitFile('/x')).toMatch(/NoNewPrivileges=yes\nUMask=0077/);
});

test('what starts a server is read back as it was written', () => {
  for (const path of [HARD, '/home/a "b" 5% $HOME\\/sharetable', '/x/&#38; &amp;/sharetable']) expect([commandInTask(taskXml(path, 'x')), commandInUnit(unitFile(path)), commandInAgent(agentFile('ShareTable', path))]).toEqual([path, path, path]);
  // As `schtasks` shows it: with names for some signs.
  expect(commandInTask('<Command>C:\\x\\conhost.exe</Command>\n<Arguments>--headless "C:\\a &amp; b\\ShareTable.cmd" run</Arguments>')).toBe('C:\\a & b\\ShareTable.cmd');
  expect(commandInTask('<Command>C:\\other.exe</Command>')).toBeNull();
  expect([commandInTask(''), commandInUnit(''), commandInAgent('')]).toEqual([null, null, null]);
  expect([isSameCommand('C:\\Zo?\\x.cmd', 'c:\\Zoë\\X.cmd', true), isSameCommand('C:\\Zo?\\x.cmd', 'D:\\Zoë\\x.cmd', true), isSameCommand('/a/x', '/A/x', false)]).toEqual([true, false, false]);
});

const isWindows = process.platform === 'win32';
test.runIf(isWindows)('a name that nobody uses has no task', () => { expect(windows.registeredAt(`ShareTable-test-${process.pid}`)).toBeNull(); });
test.runIf(isWindows)('a new folder belongs to this account, the system and the administrators alone', () => {
  const here = join(folder(), 'Zoë & 100%');
  mkdirSync(here);
  windows.closeToOthers(here);
  writeFileSync(join(here, 'state.json'), 'code');
  const rights = (path: string): string[] => spawnSync('icacls', [path], { encoding: 'latin1' }).stdout.split('\n').filter((line) => /:\(/.test(line));
  for (const path of [here, join(here, 'state.json')]) expect([path, rights(path).length]).toEqual([path, 3]);
  expect(rights(here).join()).not.toContain('(I)');
});
test('the command finds its version in folders with odd names, hands everything on, and cleans up after 77', () => {
  const here = join(folder(), isWindows ? 'ä & 100% (x)' : 'ä & "100%" $x');
  const version = join(here, 'versions', '1.0.0');
  mkdirSync(version, { recursive: true });
  writeFileSync(join(here, 'current'), '1.0.0\n');
  // Stands for `manage.js`; the command starts the Node of the version, which here is a small file that calls the real one.
  writeFileSync(join(version, 'manage.js'), 'console.log(JSON.stringify(process.argv.slice(2))); process.exitCode = Number(process.argv[3] ?? 0);');
  const command = join(here, isWindows ? 'ShareTable.cmd' : 'sharetable');
  const text = (isWindows ? windows : linux).command(here);
  writeFileSync(command, isWindows ? text.replace('"%HERE%versions\\%VERSION%\\node.exe"', `"${process.execPath}"`) : text.replace('"$HERE/versions/$VERSION/node"', `"${process.execPath}"`), { mode: 0o755 });
  const call = (...args: string[]) => (isWindows
    ? spawnSync(process.env['ComSpec'] ?? 'cmd.exe', ['/d', '/s', '/c', `""${command}" ${args.join(' ')}"`], { encoding: 'utf8', windowsVerbatimArguments: true })
    : spawnSync(command, args, { encoding: 'utf8' }));
  const { status, stdout } = call('status', '5');
  expect([status, stdout.trim()]).toEqual([5, '["status","5"]']);
  if (!isWindows) return;
  writeFileSync(join(here, 'letter.txt'), 'somebody else\'s');
  call('remove', '77');
  // What isn't ours stays, and so does the folder around it.
  expect(spawnSync('cmd.exe', ['/d', '/c', 'dir', '/b'], { cwd: here, encoding: 'utf8' }).stdout.trim()).toBe('letter.txt');
});
test.runIf(isWindows)('the program goes away after it has ended itself, without a window and with nothing left', async () => {
  const here = join(folder(), 'ä; & 100% (x) ^');
  const version = join(here, 'versions', '1.0.0');
  mkdirSync(version, { recursive: true });
  for (const name of ['current', 'work']) writeFileSync(join(here, name), '1.0.0\n');
  writeFileSync(join(version, 'manage.js'), 'process.exitCode = process.argv[2] === "remove" ? 77 : 1;');
  copyFileSync(process.execPath, join(version, 'node.exe'));
  const command = join(here, 'ShareTable.cmd');
  writeFileSync(command, windows.command(here));
  // By a program that ends at once, as the app does.
  const source = new URL('../src/systems/windows.ts', import.meta.url).href;
  const asked = spawnSync(process.execPath, ['--input-type=module', '-e', `const { windows } = await import(${JSON.stringify(source)}); await windows.removeLater(process.argv[1]); process.exit(0);`, command], { encoding: 'utf8', windowsHide: true });
  expect([asked.status, asked.stderr]).toEqual([0, '']);
  for (let i = 0; i < 200 && existsSync(here); i += 1) await new Promise((done) => { setTimeout(done, 50); });
  expect(existsSync(here)).toBe(false);
});
