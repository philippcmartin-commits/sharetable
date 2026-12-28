import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { isInDisabledList, ofAgent, ofUnit } from './autostart.ts';
import type { Autostart } from './autostart.ts';
import { escapeXml, isEntryOurs, needNotForeign, plainXml, startAlone } from './system.ts';
import type { System } from './system.ts';

function must(program: string, ...args: string[]): string {
  const { status, stdout, stderr, error } = spawnSync(program, args, { encoding: 'utf8' });
  if (status !== 0) throw new Error(`${program} ${args.join(' ')} did not work: ${error?.message ?? (stderr || stdout).trim()}`);
  return stdout;
}
const read = (file: string): string | null => (existsSync(file) ? readFileSync(file, 'utf8') : null);
/** Also one that leads nowhere any more. */
const isLink = (file: string): boolean => lstatSync(file, { throwIfNoEntry: false }) !== undefined;
function put(file: string, text: string): void { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); }

const COMMAND_FILE = `#!/bin/sh
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P) || exit 1
VERSION=$(cat "$HERE/current") || exit 1
exec "$HERE/versions/$VERSION/node" "$HERE/versions/$VERSION/manage.js" "$@"
`;
/** Also an empty folder that was there before, which keeps the rights it had. */
const closeToOthers = (folder: string): void => { chmodSync(folder, 0o700); };
const usual = { program: join(homedir(), '.local', 'lib', 'sharetable'), data: join(homedir(), 'sharetable-data') };

/** systemd reads \`%\` and \`$\` in a path as something else. */
export const unitFile = (command: string): string => `[Unit]
Description=ShareTable
After=network.target

[Service]
ExecStart="${command.replace(/[\\"]/g, '\\$&').replaceAll('%', '%%').replaceAll('$', '$$$$')}" run
Restart=on-failure
RestartSec=5
TimeoutStopSec=45
KillMode=mixed
NoNewPrivileges=yes
UMask=0077

[Install]
WantedBy=default.target
`;
/** null: it starts no ShareTable. */
export const commandInUnit = (unit: string): string | null => /^ExecStart="(.*)" run$/m.exec(unit)?.[1]?.replace(/\\([\\"])|%%|\$\$/g, (all, sign: string | undefined) => sign ?? all.charAt(0)) ?? null;
const removeLater = (command: string): Promise<void> => { startAlone([command, 'remove'], homedir()); return Promise.resolve(); };
/** `home` and `ask`: tests have a folder of their own, and nothing in place of the programs of the system. */
interface Real { home: string; /** Runs a program of the system. Throws if it says no. */ ask: (program: string, ...args: string[]) => string }
const REAL: Real = { home: homedir(), ask: must };
/** For what may well be refused, because there is nothing to end or to change. */
const attempt = (what: () => unknown): boolean => { try { what(); return true; } catch { return false; } };

export function linuxSystem({ home, ask }: Real = REAL): System {
  const units = join(home, '.config', 'systemd', 'user');
  const service = (name: string): string => `${name.toLowerCase()}.service`;
  const unitPath = (name: string): string => join(units, service(name));
  const wanted = (name: string): string => join(units, 'default.target.wants', service(name));
  const registeredAt = (name: string): string | null => commandInUnit(read(unitPath(name)) ?? '');
  const startsItself = (name: string, command: string): Autostart => ofUnit(read(unitPath(name)), registeredAt(name), isLink(wanted(name)), command);
  return {
    kind: 'linux', usual, closeToOthers, removeLater, registeredAt, startsItself, command: () => COMMAND_FILE,
    register(name, command) {
      needNotForeign(startsItself(name, command), name);
      put(unitPath(name), unitFile(command));
      ask('systemctl', '--user', 'daemon-reload');
      ask('systemctl', '--user', 'enable', service(name));
    },
    // Without `--now`, so what runs goes on.
    switchOff(name) { ask('systemctl', '--user', 'disable', service(name)); },
    unregister(name, command) {
      if (!existsSync(unitPath(name)) || ['missing', 'foreign'].includes(startsItself(name, command))) return;
      ask('systemctl', '--user', 'disable', service(name));
      rmSync(unitPath(name));
      ask('systemctl', '--user', 'daemon-reload');
    },
    // Also one that is switched off can be started. If systemd refuses, it runs without it.
    start(name, command, direct) { if (!isEntryOurs(startsItself(name, command)) || !attempt(() => ask('systemctl', '--user', 'restart', service(name)))) startAlone(direct, dirname(command)); },
    hint: `So that it also runs while you are not signed in, type once: loginctl enable-linger ${userInfo().username}`,
  };
}
export const linux = linuxSystem();

const label = (name: string): string => `local.${name.toLowerCase()}`;
const domain = (): string => `gui/${userInfo().uid}`;
export const agentFile = (name: string, command: string): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label(name)}</string>
  <key>ProgramArguments</key><array><string>${escapeXml(command)}</string><string>run</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ProcessType</key><string>Interactive</string>
  <key>ExitTimeOut</key><integer>45</integer>
</dict></plist>
`;
export function commandInAgent(agent: string): string | null {
  const command = /<key>ProgramArguments<\/key>\s*<array>\s*<string>([^<]*)<\/string>\s*<string>run<\/string>\s*<\/array>/.exec(agent)?.[1];
  return command === undefined ? null : plainXml(command);
}
export function macSystem({ home, ask }: Real = REAL): System {
  const agentPath = (name: string): string => join(home, 'Library', 'LaunchAgents', `${label(name)}.plist`);
  const target = (name: string): string => `${domain()}/${label(name)}`;
  const registeredAt = (name: string): string | null => commandInAgent(read(agentPath(name)) ?? '');
  const isDisabled = (name: string): boolean => { let said = ''; attempt(() => { said = ask('launchctl', 'print-disabled', domain()); }); return isInDisabledList(said, label(name)); };
  const startsItself = (name: string, command: string): Autostart => ofAgent(read(agentPath(name)), registeredAt(name), isDisabled(name), command);
  return {
    kind: 'mac', usual, closeToOthers, removeLater, registeredAt, startsItself, command: () => COMMAND_FILE,
    // Loading it already starts it, so that is left to `start`. If it was switched off, a new file alone changes nothing.
    register(name, command) {
      needNotForeign(startsItself(name, command), name);
      put(agentPath(name), agentFile(name, command));
      if (isDisabled(name)) ask('launchctl', 'enable', target(name));
    },
    // `bootout` would end what runs.
    switchOff(name) { ask('launchctl', 'disable', target(name)); },
    unregister(name, command) {
      if (['missing', 'foreign'].includes(startsItself(name, command))) return;
      attempt(() => ask('launchctl', 'bootout', target(name)));
      rmSync(agentPath(name));
    },
    // launchd refuses one that is switched off. That is about signing in, not about now.
    start(name, command, direct) {
      if (isEntryOurs(startsItself(name, command))) {
        attempt(() => ask('launchctl', 'bootout', target(name)));
        if (attempt(() => ask('launchctl', 'bootstrap', domain(), agentPath(name)))) return;
      }
      startAlone(direct, dirname(command));
    },
    hint: 'It starts when you sign in to this Mac.',
  };
}
export const mac = macSystem();
