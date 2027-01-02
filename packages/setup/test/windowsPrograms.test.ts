import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildLauncher, buildWindowsSetup } from '../../../tools/build/windowsSetup.ts';
import { Place } from '../src/place.ts';
import { runProgram } from '../src/systems/run.ts';
import type { Run } from '../src/systems/run.ts';
import { windowsComputer } from '../src/systems/windowsComputer.ts';
import { keepIcon } from '../src/window/windowIcon.ts';
import { folder } from './world.ts';

/** In place of the real Node, which would make every file here 100 MB: writes down how it was started, and does what the file `do` beside it says. */
const STAND_IN = `using System; using System.Collections; using System.Diagnostics; using System.IO; using System.Threading;
static class Node { static int Main(string[] given) {
  string told = Array.IndexOf(given, "--link") < 0 ? "" : Console.In.ReadToEnd();
  string here = AppDomain.CurrentDomain.BaseDirectory, note = Environment.GetEnvironmentVariable("STAND_IN_NOTE");
  var icacls = Process.Start(new ProcessStartInfo("icacls.exe", "\\"" + here.TrimEnd('\\\\') + "\\"") { UseShellExecute = false, RedirectStandardOutput = true });
  string rights = icacls.StandardOutput.ReadToEnd(), left = "";
  foreach (DictionaryEntry one in Environment.GetEnvironmentVariables()) if (((string)one.Key).ToUpperInvariant().StartsWith("NODE_")) left += one.Key + " ";
  File.WriteAllText(note + ".new", here + "\\n" + string.Join("\\u0001", given) + "\\n" + left + "\\n" + rights.Replace("\\r", "").Replace("\\n", "|") + "\\n" + told);
  File.Move(note + ".new", note);
  string what = File.ReadAllText(Path.Combine(here, "do"));
  if (what == "fail") { Console.Error.WriteLine("it fell over"); return 3; }
  Console.WriteLine("The window is open");
  if (what == "wait") for (int i = 0; i < 200 && !File.Exists(note + ".end"); i++) Thread.Sleep(50);
  return 0;
} }`;

let built = '';
const buildProgram = (name: string, what: string): string => {
  const program = join(built, name);
  mkdirSync(program);
  copyFileSync(join(built, 'node.exe'), join(program, 'node.exe'));
  writeFileSync(join(program, 'manage.js'), '');
  writeFileSync(join(program, 'do'), what);
  return program;
};
const isWindows = process.platform === 'win32';
if (isWindows) {
  beforeAll(() => {
    built = mkdtempSync(join(tmpdir(), 'toastable-programs-'));
    writeFileSync(join(built, 'node.cs'), STAND_IN);
    execFileSync(join(process.env['SystemRoot'] ?? '', 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'), ['/nologo', `/out:${join(built, 'node.exe')}`, join(built, 'node.cs')], { stdio: ['ignore', 'pipe', 'inherit'] });
    for (const what of ['go', 'wait', 'fail']) buildWindowsSetup(buildProgram(what, what), join(built, `${what}.exe`), '1.2.3-beta');
    buildLauncher(built, '1.2.3');
  }, 60_000);
  afterAll(() => { rmSync(built, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
}

const until = async (isSo: () => boolean): Promise<void> => {
  for (let i = 0; i < 400; i++) { if (isSo()) return; await new Promise((done) => { setTimeout(done, 25); }); }
  throw new Error('That never happened');
};
/** Everything that the program may touch lies in one folder, also what is a temp folder to it. */
function world() {
  const here = folder();
  const temp = join(here, 'temp ä');
  const rehearsal = `${join(here, 'a b 100%')}\\`;
  mkdirSync(temp);
  const note = join(here, 'note');
  const env = { ...process.env, TMP: temp, TEMP: temp, STAND_IN_NOTE: note, NODE_OPTIONS: '--require evil.js', NODE_TLS_REJECT_UNAUTHORIZED: '0', TOASTABLE_NO_PAUSE: '1' };
  const seen = () => { const [at = '', given = '', left = '', rights = '', told = ''] = readFileSync(note, 'utf8').split('\n'); return { at, given: given.split('\u0001'), left, told, rights: rights.split('|').filter((line) => /:\(/.test(line)) }; };
  return { here, temp, note, env, seen, rehearsal };
}

describe.runIf(isWindows)('Toastable.exe icon', () => {
  // Whether a window really gets it can only be seen with a window, and tests open none.
  it('is ready at once, and ends with the program that started it', async () => {
    const keeper = spawn(join(built, 'Toastable.exe'), ['icon'], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    let said = '';
    keeper.stdout.on('data', (part: Buffer) => { said += String(part); });
    const ended = new Promise((done) => { keeper.on('exit', done); });
    await until(() => said !== '');
    expect([said.trim(), keeper.exitCode]).toEqual(['ready', null]);
    keeper.stdin.end();
    expect(await ended).toBe(0);
  });
  it('is not waited for where it is missing or not needed', async () => {
    await keepIcon(join(built, 'nothing.exe'), 'win32');
    await keepIcon(join(built, 'Toastable.exe'), 'linux');
  });
});

describe.runIf(isWindows)('Toastable-Setup.exe', () => {
  it('unpacks into a folder of its own that only this account can open, starts, and cleans up', () => {
    const { temp, env, seen, rehearsal } = world();
    const { status, stderr } = spawnSync(join(built, 'go.exe'), ['--rehearse', rehearsal, '--port', '4567'], { env, encoding: 'utf8' });
    expect([status, stderr]).toEqual([0, '']);
    const { at, given, left, rights } = seen();
    expect(at.startsWith(join(temp, 'Toastable-Setup-'))).toBe(true);
    expect(at).toMatch(/Toastable-Setup-[0-9a-f]{32}\\program\\$/);
    expect(given).toEqual([join(at, 'manage.js'), 'guide', '--rehearse', rehearsal, '--port', '4567']);
    expect(left).toBe('');
    // This account and Windows itself. The folder above lets the administrators in as well.
    expect(rights).toHaveLength(2);
    expect(readdirSync(temp)).toEqual([]);
  });
  it('says what went wrong, and cleans up then too', () => {
    const { temp, env, rehearsal } = world();
    const { status, stderr } = spawnSync(join(built, 'fail.exe'), ['--rehearse', rehearsal], { env, encoding: 'utf8' });
    expect([status, stderr.includes('it fell over'), readdirSync(temp)]).toEqual([1, true, []]);
    expect(stderr.length).toBeGreaterThan(80);
  });
  it('takes nothing else that somebody could hand over', () => {
    const { env, note } = world();
    for (const given of [['--rehearse'], ['install'], ['--rehearse', 'x', '--to', 'y'], ['/S']]) expect([given, spawnSync(join(built, 'go.exe'), given, { env }).status]).toEqual([given, 1]);
    expect(existsSync(note)).toBe(false);
  });
  it('runs once at a time, and leaves alone what another one still needs', async () => {
    const { temp, env, note, rehearsal } = world();
    const first = spawn(join(built, 'wait.exe'), ['--rehearse', rehearsal], { env, stdio: 'ignore' });
    const ended = new Promise((done) => { first.on('exit', done); });
    try {
      await until(() => existsSync(note));
      const second = spawnSync(join(built, 'wait.exe'), ['--rehearse', rehearsal], { env, encoding: 'utf8' });
      expect([second.status, second.stderr.trim().length > 40]).toEqual([1, true]);
      const [running = ''] = readdirSync(temp);
      const old = `Toastable-Setup-${'ab'.repeat(16)}`;
      const own = 'Toastable-Setup-letters';
      for (const name of [old, own]) { mkdirSync(join(temp, name)); mkdirSync(join(temp, name, 'program')); writeFileSync(join(temp, name, 'program', 'node.exe'), ''); }
      const another = (): string[] => { rmSync(note, { force: true }); expect(spawnSync(join(built, 'go.exe'), ['--rehearse', `${rehearsal}2`], { env }).status).toBe(0); return readdirSync(temp).sort(); };
      expect(another()).toEqual([running, own].sort());
      expect(readdirSync(join(temp, running)).sort()).toEqual(['in-use', 'program']);
      // Nothing else in there: installing copies all of it.
      expect(readdirSync(join(temp, running, 'program')).sort()).toEqual(['do', 'manage.js', 'node.exe']);
      // Ended by force, its Node goes on: somebody may still be working in the window.
      first.kill();
      await ended;
      expect(another()).toEqual([running, own].sort());
      expect(readdirSync(join(temp, running, 'program'))).toContain('manage.js');
      writeFileSync(`${note}.end`, '');
      await until(() => another().length === 1);
      expect(readdirSync(temp)).toEqual([own]);
    } finally { writeFileSync(`${note}.end`, ''); first.kill(); await ended; }
  });
  it('loads nothing that lies beside it', () => {
    const { here, env, seen, rehearsal } = world();
    const downloads = join(here, 'Downloads');
    mkdirSync(downloads);
    copyFileSync(join(built, 'go.exe'), join(downloads, 'Toastable-Setup.exe'));
    // Whoever loads one of these gets an error, because there is no program in it.
    for (const name of ['version', 'uxtheme', 'cryptbase', 'cryptsp', 'bcrypt', 'dwmapi', 'mscoree', 'clr', 'clrjit', 'profapi', 'rsaenh', 'comctl32', 'propsys', 'ucrtbase_clr0400', 'vcruntime140_clr0400', 'clrcompression', 'System.IO.Compression', 'windows.storage']) writeFileSync(join(downloads, `${name}.dll`), 'no program');
    for (const name of ['node.exe', 'icacls.exe', 'manage.js']) writeFileSync(join(downloads, name), 'no program');
    const { status, stderr } = spawnSync(join(downloads, 'Toastable-Setup.exe'), ['--rehearse', rehearsal], { env, cwd: downloads, encoding: 'utf8' });
    expect([status, stderr]).toEqual([0, '']);
    expect(seen().at.startsWith(downloads)).toBe(false);
  });
  it('says what it is, and never asks for an administrator', () => {
    const command = '$one = (Get-Item -LiteralPath $env:FILE).VersionInfo; "$($one.ProductName)|$($one.FileDescription)|$($one.FileVersion)|$($one.ProductVersion)"';
    expect(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { env: { ...process.env, FILE: join(built, 'go.exe') }, encoding: 'utf8' }).trim()).toBe('Toastable|Toastable Setup|1.2.3.0|1.2.3-beta');
    for (const file of ['go.exe', 'Toastable.exe']) expect(readFileSync(join(built, file), 'latin1')).toContain('level="asInvoker"');
  });
});

describe.runIf(isWindows)('Toastable.exe', () => {
  const launcher = (): string => join(built, 'Toastable.exe');
  const shown = (...given: string[]) => { const { status, stdout } = spawnSync(launcher(), [...given, '--show'], { encoding: 'utf8' }); return [status, stdout.trim()]; };
  it('would start only netsh of Windows as administrator, with fixed words and one number', () => {
    const netsh = `runas ${join(process.env['SystemRoot'] ?? '', 'system32', 'netsh.exe')} advfirewall firewall`.toLowerCase();
    const [status, said] = shown('firewall-open', '4343');
    expect([status, String(said).toLowerCase()]).toEqual([0, `${netsh} add rule name=toastable-4343 dir=in action=allow protocol=tcp localport=4343 profile=private`]);
    expect(String(shown('firewall-close', '4343')[1]).toLowerCase()).toBe(`${netsh} delete rule name=toastable-4343`);
  });
  it.each(['80', '1023', '65536', '04343', '4343 ', '4343\n', '+4343', '4343 profile=any', '٤٣٤٣', '4343&calc', ''])('takes no other number: %j', (port) => {
    expect(shown('firewall-open', port)).toEqual([1, '']);
    expect(shown('firewall-close', port)).toEqual([1, '']);
  });

  it('says where the desktop of this account is, and changes nothing there', () => {
    const { status, stdout } = spawnSync(launcher(), ['desktop'], { encoding: 'utf8' });
    expect([status, isAbsolute(stdout), stdout.trim() === stdout, existsSync(stdout)]).toEqual([0, true, true, true]);
    expect(spawnSync(launcher(), ['desktop', 'more'], { env: { ...process.env, TOASTABLE_NO_PAUSE: '1' } }).status).toBe(1);
  });
  it('makes a link that is known again as one to this folder, and to no other', async () => {
    const { here } = world();
    const [desktop, folders] = [join(here, 'Schreibtisch ä'), ['Zoë & 100%', 'Zoë & 100% 2'].map((name) => join(here, name))];
    mkdirSync(desktop);
    for (const one of folders) { mkdirSync(one); copyFileSync(launcher(), join(one, 'Toastable.exe')); }
    // Only where the desktop is comes from us, so nothing lands on the real one.
    const run: Run = (program, args) => (args[0] === 'desktop' ? Promise.resolve({ code: 0, said: desktop }) : runProgram(program, args));
    const [ours, other] = folders.map((one) => new Place(one));
    if (!ours || !other) throw new Error('No folders');
    const computer = windowsComputer(run);
    await computer.addToDesktop(other);
    expect([readdirSync(desktop), await computer.hasDesktopIcon(other), await computer.hasDesktopIcon(ours)]).toEqual([['Toastable.lnk'], true, false]);
    await computer.addToDesktop(ours);
    expect([await computer.hasDesktopIcon(ours), await computer.hasDesktopIcon(other)]).toEqual([true, false]);
    // Windows has a second, short name for it, and some programs are told only that one.
    const short = spawnSync('cmd.exe', ['/d', '/c', `for %A in ("${ours.folder}") do @echo %~sA`], { encoding: 'utf8', windowsVerbatimArguments: true }).stdout.trim();
    expect(await computer.hasDesktopIcon(new Place(short))).toBe(true);
    await computer.removeFromDesktop(ours);
    expect(readdirSync(desktop)).toEqual([]);
  });

  function installed(what: string, current = '1.0.0') {
    const more = world();
    const place = join(more.here, 'Zoë 100%');
    mkdirSync(place);
    cpSync(join(built, what), join(place, 'versions', '1.0.0'), { recursive: true });
    copyFileSync(launcher(), join(place, 'Toastable.exe'));
    writeFileSync(join(place, 'current'), `${current}\n`);
    return { ...more, place, open: (...given: string[]) => spawnSync(join(place, 'Toastable.exe'), given, { env: more.env, encoding: 'utf8' }) };
  }
  it('opens the version that is installed, hands on a link where no other program can read it, and does not stay', async () => {
    const { place, env, seen, note } = installed('wait');
    const link = 'toastable:https://studio.local:4343/join#1.ab" --eval "x\\';
    const isOver = (): boolean => { try { rmSync(join(place, 'versions', '1.0.0', 'node.exe')); return true; } catch { return false; } };
    const opened = spawn(join(place, 'Toastable.exe'), [link], { env, stdio: 'ignore' });
    try {
      // The app itself runs until its `note.end`, which comes later.
      expect(await new Promise((done) => { opened.on('exit', done); })).toBe(0);
      expect(seen()).toMatchObject({ at: `${join(place, 'versions', '1.0.0')}\\`, given: [join(place, 'versions', '1.0.0', 'manage.js'), 'open', '--link'], left: '', told: link });
      expect(isOver()).toBe(false);
    } finally {
      writeFileSync(`${note}.end`, '');
      await until(isOver);
    }
  });
  it('says what is wrong instead of doing nothing', () => {
    const broken = installed('fail').open();
    expect([broken.status, broken.stderr.includes('it fell over')]).toEqual([1, true]);
    for (const current of ['2.0.0', '..\\..\\elsewhere', '']) {
      const { open, note } = installed('go', current);
      const { status, stderr } = open();
      expect([current, status, stderr.length > 40, existsSync(note)]).toEqual([current, 1, true, false]);
    }
  });
  it('takes nothing but a link, and the word of Windows\' list of programs', () => {
    const { open, note, seen } = installed('go');
    for (const given of [['https://evil.example'], ['--rehearse', 'x'], ['toastable:x', 'y'], ['firewall-open'], ['remove', 'x'], ['Remove']]) expect([given, open(...given).status]).toEqual([given, 1]);
    expect(existsSync(note)).toBe(false);
    expect([open('remove').status, seen().told]).toEqual([0, 'remove']);
  });
  it('makes a link for the menu, also in folders with other letters', () => {
    const { here, place, open } = installed('go');
    const file = join(here, 'Меню', 'Toastable.lnk');
    expect(open('link', file).status).toBe(0);
    // Never as text from an odd place: Node 26.7 has died of that.
    expect(readFileSync(file).includes(Buffer.from('Zoë 100%\\Toastable.exe', 'utf16le'))).toBe(true);
    expect(statSync(file).size).toBeGreaterThan(300);
    expect(place).toContain('Zoë');
  });
});
