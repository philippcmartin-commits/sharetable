import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { Place } from '../src/place.ts';
import { isInDisabledList, ofAgent, ofTask, ofUnit } from '../src/systems/autostart.ts';
import { agentFile, commandInAgent, commandInUnit, linuxSystem, macSystem, unitFile } from '../src/systems/unix.ts';
import { linuxComputer, macComputer } from '../src/systems/unixComputer.ts';
import { commandInTask, taskXml, windowsSystem } from '../src/systems/windows.ts';
import { folder } from './world.ts';

const OURS = '/home/zoe/.local/lib/sharetable/sharetable';

it('Windows: a task that is switched off stays off, a missing one is asked about', () => {
  const command = 'C:\\Users\\Zoe\\ShareTable.cmd';
  const xml = taskXml(command, 'PC\\Zoe');
  const stands = (text: string | null, ours = command, isThere = true) => ofTask(text, text === null ? null : commandInTask(text), ours, () => isThere);
  // As Windows writes it for a task that somebody has switched off.
  const off = xml.replace('<Priority>5</Priority>', '<Enabled>false</Enabled><Priority>5</Priority>');
  expect([stands(xml), stands(xml, 'c:\\users\\zoe\\sharetable.cmd'), stands(off), stands(null), stands('<Task></Task>')]).toEqual(['on', 'on', 'off', 'missing', 'damaged']);
  // Another ShareTable, one that is gone, another program, and what is no program at all.
  const other = xml.replace(/<Command>.*<\/Arguments>/s, '<Command>C:\\other.exe</Command>');
  const theirs = 'D:\\Other\\ShareTable.cmd';
  const noProgram = '<Task><Actions><ComHandler><ClassId>{1}</ClassId></ComHandler></Actions></Task>';
  expect([stands(xml, theirs), stands(xml, theirs, false), stands(other), stands(other, command, false), stands(noProgram)]).toEqual(['foreign', 'missing', 'foreign', 'foreign', 'foreign']);
});
const THEIRS = '[Service]\nExecStart=/opt/other/sharetable-sync --daemon\n[Install]\nWantedBy=default.target\n';
const THEIR_AGENT = '<plist version="1.0"><dict><key>Label</key><string>local.test</string><key>ProgramArguments</key><array><string>/opt/other/sync</string></array></dict></plist>\n';
it('Linux: the link that switches it on says whether it was on, also when the unit is lost', () => {
  const stands = (unit: string | null, isLinked: boolean, isThere = true) => ofUnit(unit, commandInUnit(unit ?? ''), isLinked, OURS, () => isThere);
  expect([stands(unitFile(OURS), true), stands(unitFile(OURS), false), stands(null, true), stands(null, false), stands('ExecStart="/home/zo', true)]).toEqual(['on', 'off', 'damaged', 'missing', 'damaged']);
  const other = unitFile('/other/sharetable');
  expect([stands(other, true), stands(other, false), stands(other, true, false), stands(THEIRS, true), stands(THEIRS, false, false)]).toEqual(['foreign', 'foreign', 'missing', 'foreign', 'foreign']);
});
it('Mac: a file that is there starts it, unless the Mac has it in its list of what is switched off', () => {
  const stands = (agent: string | null, isDisabled = false, isThere = true) => ofAgent(agent, commandInAgent(agent ?? ''), isDisabled, OURS, () => isThere);
  const ours = agentFile('ShareTable', OURS);
  expect([stands(ours), stands(ours, true), stands(ours.slice(0, 300)), stands('', true), stands(null)]).toEqual(['on', 'off', 'damaged', 'missing', 'missing']);
  const other = agentFile('ShareTable', '/other');
  expect([stands(other), stands(other, false, false), stands(THEIR_AGENT), stands('bplist00')]).toEqual(['foreign', 'missing', 'foreign', 'foreign']);
  const said = (state: string): string => `disabled services = {\n\t\t"com.example.x" => disabled\n\t\t"local.sharetable" => ${state}\n\t}\n`;
  expect(['disabled', 'true', 'enabled', 'false'].map((state) => isInDisabledList(said(state), 'local.sharetable'))).toEqual([true, true, false, false]);
  expect(isInDisabledList(said('disabled'), 'local.sharetable2')).toBe(false);
});

/** A home of its own, and nothing of the real system. `says`: what one of its programs answers. */
function asked(says: Record<string, string> = {}, refuses: readonly string[] = []) {
  const home = folder();
  const calls: string[] = [];
  const ask = (program: string, ...args: string[]): string => {
    calls.push([program, ...args].join(' '));
    if (refuses.some((one) => args.includes(one))) throw new Error('refused');
    return says[args[0] ?? ''] ?? '';
  };
  return { home, ask, calls };
}
it('Linux: puts the unit back as the installation makes it, and switches it on', () => {
  const { home, ask, calls } = asked();
  const system = linuxSystem({ home, ask });
  const unit = join(home, '.config', 'systemd', 'user', 'sharetable.service');
  expect(system.startsItself('ShareTable', OURS)).toBe('missing');
  system.register('ShareTable', OURS);
  expect([readFileSync(unit, 'utf8'), calls]).toEqual([unitFile(OURS), ['systemctl --user daemon-reload', 'systemctl --user enable sharetable.service']]);
  expect(system.startsItself('ShareTable', OURS)).toBe('off');
  const link = join(dirname(unit), 'default.target.wants', 'sharetable.service');
  mkdirSync(dirname(link));
  // As `systemctl enable` does it. Windows lets not everybody make a link, and here only its name counts.
  try { symlinkSync(unit, link); } catch { writeFileSync(link, ''); }
  expect(system.startsItself('ShareTable', OURS)).toBe('on');
  rmSync(unit);
  expect(system.startsItself('ShareTable', OURS)).toBe('damaged');
});
it('Mac: puts the agent back, and takes it out of the list only when it is wished', () => {
  const { home, ask, calls } = asked({ 'print-disabled': '"local.sharetable" => disabled' });
  const system = macSystem({ home, ask });
  const agent = join(home, 'Library', 'LaunchAgents', 'local.sharetable.plist');
  system.register('ShareTable', OURS);
  expect([readFileSync(agent, 'utf8'), calls.at(-1)?.startsWith('launchctl enable gui/')]).toEqual([agentFile('ShareTable', OURS), true]);
  expect([system.startsItself('ShareTable', OURS), macSystem({ home, ask: () => '' }).startsItself('ShareTable', OURS)]).toEqual(['off', 'on']);
  writeFileSync(agent, 'half a fi');
  expect(macSystem({ home, ask: () => '' }).startsItself('ShareTable', OURS)).toBe('damaged');
});
it('Windows: switches a task off and on again without ending what runs, and makes it anew only if that is refused', () => {
  const command = 'C:\\Users\\Zoe\\ShareTable.cmd';
  const [on, off] = [taskXml(command, 'x'), taskXml(command, 'x').replace('<Priority>5</Priority>', '<Enabled>false</Enabled><Priority>5</Priority>')];
  /** Keeps one task, as Windows does it. */
  const windows = (task: string | null, refuses?: string) => {
    const world = { task, calls: [] as string[] };
    const system = windowsSystem((what, ...rest) => {
      if (what === '/Query') { if (world.task === null) throw new Error('There is none'); return world.task; }
      world.calls.push([what, ...rest].filter((one) => /^\/[A-Za-z]+$/.test(one)).join(' '));
      if (rest.includes(refuses ?? 'nothing')) throw new Error('Access is denied');
      world.task = what === '/Create' || rest.includes('/ENABLE') ? on : off;
      return '';
    });
    return { world, system };
  };
  const { world, system } = windows(on);
  system.switchOff('ShareTable');
  expect([system.startsItself('ShareTable', command), system.registeredAt('ShareTable')]).toEqual(['off', command]);
  system.register('ShareTable', command);
  // Neither /End nor /Run: whoever works with it notices nothing.
  expect([system.startsItself('ShareTable', command), world.calls]).toEqual(['on', ['/Change /TN /DISABLE', '/Change /TN /ENABLE']]);
  const refusing = windows(off, '/ENABLE');
  refusing.system.register('ShareTable', command);
  expect([refusing.system.startsItself('ShareTable', command), refusing.world.calls.at(-1)]).toEqual(['on', '/Create /F /TN /XML']);
  expect(() => { windows(on, '/DISABLE').system.switchOff('ShareTable'); }).toThrow('Access is denied');
});
it.each([['Linux', linuxSystem, 'systemctl --user disable sharetable.service'], ['Mac', macSystem, 'launchctl disable gui/']] as const)('%s: switching off ends nothing that runs, and forgets nothing', (_, make, wanted) => {
  const { home, ask, calls } = asked();
  const system = make({ home, ask });
  system.register('ShareTable', OURS);
  calls.length = 0;
  system.switchOff('ShareTable');
  expect([calls.length, calls[0]?.startsWith(wanted), calls.join().match(/--now|stop|bootout|kill/), system.registeredAt('ShareTable')]).toEqual([1, true, null, OURS]);
});
it.each([['Linux', linuxSystem, 'restart'], ['Mac', macSystem, 'bootstrap']] as const)('%s: runs without the system when that refuses, as with one that is switched off', async (_, make, refused) => {
  const { home, ask, calls } = asked({}, [refused]);
  const system = make({ home, ask });
  // Its folder is where the program begins, and Windows deletes no folder that a program is in.
  const command = join(process.cwd(), 'sharetable');
  system.register('ShareTable', command);
  const note = join(home, 'ran');
  system.start('ShareTable', command, [process.execPath, '-e', `require('fs').writeFileSync(${JSON.stringify(note)}, '')`]);
  for (let i = 0; i < 200 && !existsSync(note); i += 1) await new Promise((done) => { setTimeout(done, 25); });
  expect([existsSync(note), calls.some((one) => one.includes(refused))]).toEqual([true, true]);
});

/** Something else under our name. `now`: what is there afterwards. */
function taken(kind: 'Windows' | 'Linux' | 'Mac') {
  const { home, ask, calls } = asked();
  if (kind === 'Windows') return { calls, now: () => '', theirs: '', system: windowsSystem((...args) => { calls.push(args.join(' ')); return '<Task><Actions><Exec><Command>C:\\other.exe</Command></Exec></Actions></Task>'; }) };
  const [file, theirs, make] = kind === 'Linux' ? [join(home, '.config', 'systemd', 'user', 'test.service'), THEIRS, linuxSystem] as const : [join(home, 'Library', 'LaunchAgents', 'local.test.plist'), THEIR_AGENT, macSystem] as const;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, theirs);
  return { calls, now: () => readFileSync(file, 'utf8'), theirs, system: make({ home, ask }) };
}
const CHANGES = /\/(Create|Run|Delete)|daemon-reload|enable|disable |restart|boot/;
const LITTLE = [process.execPath, '--version'] as const;
it.each(['Windows', 'Linux', 'Mac'] as const)('%s: an entry of somebody else under our name is never written over, started or taken away', (kind) => {
  const { system, calls, now, theirs } = taken(kind);
  const here = join(process.cwd(), 'sharetable');
  expect([system.startsItself('Test', here), system.registeredAt('Test')]).toEqual(['foreign', null]);
  expect(() => { system.register('Test', here); }).toThrow('starts something else');
  system.unregister('Test', here);
  system.start('Test', here, LITTLE);
  expect([calls.filter((one) => CHANGES.test(one)), now()]).toEqual([[], theirs]);
});
it('what starts another ShareTable, or one that has moved away, is not started in place of this one', () => {
  const here = join(process.cwd(), 'sharetable');
  const { home, ask, calls } = asked();
  const elsewhere = join(folder(), 'gone', 'sharetable');
  let task = '';
  const windows = windowsSystem((...args) => { calls.push(args.join(' ')); if (args[0] === '/Create') task = taskXml(elsewhere, 'PC\\Zoe'); return task; });
  for (const system of [windows, linuxSystem({ home, ask }), macSystem({ home, ask })]) {
    system.register('Test', elsewhere);
    calls.length = 0;
    system.start('Test', here, LITTLE);
    expect(calls.filter((one) => CHANGES.test(one))).toEqual([]);
    // It is gone, so its entry is in nobody's way.
    expect(system.startsItself('Test', here)).toBe('missing');
  }
});

it('Linux and Mac: put the entry in the menu back, also when it lost its right to run', async () => {
  const home = folder();
  const place = new Place(join(home, 'program'));
  const run = () => Promise.resolve({ code: 0, said: '' });
  const [entry, info, start] = [join(home, '.local', 'share', 'applications', 'sharetable.desktop'), join(home, 'Applications', 'ShareTable.app', 'Contents', 'Info.plist'), join(home, 'Applications', 'ShareTable.app', 'Contents', 'MacOS', 'ShareTable')];
  for (const computer of [linuxComputer(run, home), macComputer(run, home)]) await computer.addToMenu(place);
  const texts = [entry, info, start].map((file) => readFileSync(file, 'utf8'));
  expect([texts[0]?.includes(' open %u'), texts[1]?.includes('local.sharetable.app'), texts[2]?.includes(' open\n')]).toEqual([true, true, true]);
  rmSync(entry);
  rmSync(info);
  writeFileSync(start, 'damaged');
  chmodSync(start, 0o600);
  for (const computer of [linuxComputer(run, home), macComputer(run, home)]) await computer.addToMenu(place);
  expect([entry, info, start].map((file) => readFileSync(file, 'utf8'))).toEqual(texts);
  if (process.platform !== 'win32') expect(statSync(start).mode & 0o777).toBe(0o755);
});
