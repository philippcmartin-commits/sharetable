import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Known, usualAppFolder } from './app/known.ts';
import { IS_BELOW, NEXT, keepNext } from './arriving/keepNext.ts';
import { linkFrom, openApp, openElsewhere, openWindow } from './app/open.ts';
import { rehearsal } from './app/rehearsal.ts';
import { lookAt } from './found.ts';
import type { Setting } from './guide/context.ts';
import { showItself } from './guide/local.ts';
import { USUAL_NAME, USUAL_PORT, alone, install, placeToUse, remove, startAndWait, stop, update, versionOf } from './install.ts';
import { Place } from './place.ts';
import type { State } from './place.ts';
import { goOnWith, repair } from './repair.ts';
import type { Repaired } from './repair.ts';
import type { Trouble } from './refusal.ts';
import { restoreBackup } from './restore.ts';
import { realServer } from './server/linux.ts';
import { hostOf, prepareServer } from './server/prepare.ts';
import { run } from './run.ts';
import { leaveInternet, whileStopped } from './serverCommand.ts';
import { lackOf, lostTables } from './tables.ts';
import { cloudflare } from './tunnel/cloudflare.ts';
import type { Computer } from './systems/computer.ts';
import { runProgram } from './systems/run.ts';
import type { System } from './systems/system.ts';
import { linux, mac } from './systems/unix.ts';
import { linuxComputer, macComputer } from './systems/unixComputer.ts';
import { windows } from './systems/windows.ts';
import { windowsComputer } from './systems/windowsComputer.ts';

const HELP = `Toastable

Out of the folder you downloaded:
  guide                          The same in a window, with questions. Also connects to a Toastable of somebody else
    --rehearse <folder>          Only try it out: everything goes into this folder, no window opens, and the computer is asked for nothing. --port as below
  install                        Install it, or update the version that is there
    --to <folder>                Where the program goes
    --data <folder>              Where the data goes. Never deleted by this program
    --port <number>              Default 4300
    --name <name>                Of the task or service, default Toastable. For a second one on the same computer
    --no-autostart               Don't start it with the computer
  repair                         Put back what is missing or damaged, for the version that is installed. The tables are copied first and stay as they are
    --to <folder>                Where the program is
    --data <folder>              Where the tables are. Only if Toastable doesn't know it any more, or doesn't find them there
    --empty                      Begin with empty tables in this folder. Those from before stay wherever they are
    --autostart                  Start it with the computer from now on. Without this, that stays as it is

  server <address>               For a rented server with Linux: installs or updates Toastable for an account of its own, and Caddy in front of it, which has the
                                 certificate, for example server tables.example.com. Says first what it will do. Needs the administrator of the server
    --yes                        Don't ask
    --door-port <number>         Where Caddy hands it over, default 4343
    --own-certificate            Only to try it: Caddy signs the certificate itself, and browsers warn

Once it is installed:
  open                           Open the app
  start | stop | status          What it says
    start --data <folder>        Where the tables are now, if Toastable doesn't find them any more. With --empty: begin with empty ones there
  remove                         Take the program away. The data stays
  restore --from <folder>        Put a backup in place of the data. Asks which one, and for its password. The data from before is kept beside it
  reset-password <email>         Make a code for a new password, valid for one hour
  remove-second-factor <email>   Turn off the authenticator app of someone who lost it
  restore-account <email>        Let a suspended person in again
  open-for-proxy <address>       Let others in through a program in front that has the certificate, for example https://tables.example.com
    --door-port <number>         Where that program connects, default 4343
    --from <network>             Where it runs, if not on this computer, for example 172.18.0.0/16
    --before <networks>          Other programs that visitors come through before it, such as those of Cloudflare
  close-door                     Let only this computer in
  run                            Used by the system: keeps the server running`;
const NO_SCREEN = `This computer has no screen, so no window can open.
On a rented server, with the address that people shall open:
  sudo sh Toastable-Setup.run server tables.example.com
Only for this account and this computer: unpack the folder and run ./install.sh`;
/** Tells the command file of Windows to delete the version that is running right now. */
const REMOVED = 77;
/** Handed to the server's own program, which needs the data folder for itself. */
const FOR_SERVER = new Set(['reset-password', 'remove-second-factor', 'restore-account', 'open-for-proxy', 'close-door']);

const here = dirname(fileURLToPath(import.meta.url));
const systems: Partial<Record<NodeJS.Platform, [System, () => Computer]>> = { win32: [windows, windowsComputer], linux: [linux, linuxComputer], darwin: [mac, macComputer] };
const say = (line: string): void => { console.log(line); };
const warn = (_: unknown, line: string): void => { say(line); };

async function main(): Promise<number> {
  const { values, positionals: [command = 'status', ...rest] } = parseArgs({
    allowPositionals: true,
    options: {
      to: { type: 'string' }, data: { type: 'string' }, port: { type: 'string', default: String(USUAL_PORT) }, name: { type: 'string', default: USUAL_NAME },
      'door-port': { type: 'string' }, from: { type: 'string' }, before: { type: 'string' }, 'no-autostart': { type: 'boolean' }, autostart: { type: 'boolean' }, empty: { type: 'boolean' },
      rehearse: { type: 'string' }, link: { type: 'boolean' }, yes: { type: 'boolean' }, 'own-certificate': { type: 'boolean' }, help: { type: 'boolean' },
    },
  });
  if (values.help) { say(HELP); return 0; }
  const ours = systems[process.platform];
  if (!ours) throw new Error(`Toastable can't be installed on ${process.platform}`);
  const [system, computer] = [ours[0], ours[1]()];
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error(`${values.port} is not a port`);
  const settingFor = (place: Place): Setting => ({
    mode: 'setup', place, system, computer, known: new Known(usualAppFolder()), release: here, cloudflare: cloudflare(runProgram),
    wanted: { data: system.usual.data, downloads: join(homedir(), 'Downloads'), port, name: values.name, autostart: true },
  });
  if (values.empty && values.data === undefined) throw new Error('Say with --data in which folder the empty tables shall be. Nothing was changed.');
  /** Of a person who says where the tables are. */
  const answer = { ...(values.data === undefined ? {} : { tables: resolve(values.data), isEmpty: values.empty === true }), name: values.name, port };
  if (command === 'server') {
    if (process.platform !== 'linux') throw new Error('This prepares a server with Linux. On a server with Windows or a Mac, open the setup file there and answer its questions.');
    const host = hostOf(rest[0] ?? '');
    if (host === null) throw new Error('Say at which address people shall open it, for example: server tables.example.com');
    const doorPort = Number(values['door-port'] ?? 4343);
    if (!Number.isInteger(doorPort) || doorPort < 1024 || doorPort > 65_535) throw new Error(`${values['door-port'] ?? ''} is not a port for this`);
    // Caddy and the new account have to read what is written here.
    process.umask(0o022);
    return await prepareServer(realServer(here, values.yes === true), { host, port: doorPort, isOwnCertificate: values['own-certificate'] === true }) ? 0 : 1;
  }
  if (command === 'guide') {
    if (process.platform === 'linux' && values.rehearse === undefined && !process.env['DISPLAY'] && !process.env['WAYLAND_DISPLAY']) throw new Error(NO_SCREEN);
    const setting = values.rehearse === undefined ? settingFor(placeToUse(system, values.name)) : rehearsal(resolve(values.rehearse), { release: here, port, system, computer });
    if ((await openWindow(setting, { say })).wasSeen) return 0;
    throw new Error('No browser could be opened. Toastable needs one, for example Edge or Chrome.');
  }
  if (command === 'install') {
    const place = new Place(resolve(values.to ?? system.usual.program));
    const job = { place, system, release: here, say, warn };
    const found = place.isUntried ? null : lookAt(job, values.name);
    if (found) {
      if (found.version === null || (found.isBroken && found.version === versionOf(here))) throw new Error(`The Toastable in ${place.folder} is damaged. "repair" in place of "install" puts back what is missing`);
      describe(await update(job, found.asksForTables ? answer : { name: values.name, port }));
      say(`Updated to version ${versionOf(here)}`);
      return 0;
    }
    say(`Installing in ${place.folder}`);
    const state = await install(job, { data: resolve(values.data ?? system.usual.data), port, name: values.name }, { autostart: !values['no-autostart'] });
    say(`\nInstalled. The data is in ${place.settings.data}\nThe command is ${place.command}\n${values['no-autostart'] ? 'It doesn\'t start by itself.' : system.hint}\n`);
    describe(state);
    return 0;
  }
  if (command === 'repair') {
    const place = values.to === undefined ? placeToUse(system, values.name) : new Place(resolve(values.to));
    const troubles = new Set<Trouble>();
    const wish = { ...answer, autostart: values.autostart === true, addToMenu: () => showItself({ computer, place, known: new Known(usualAppFolder()), troubles }) };
    describeRepair(await repair({ place, system, release: here, say, warn }, wish));
    if (troubles.has('desktop')) say('The icon on the desktop could not be put back');
    return 0;
  }
  if (basename(dirname(here)) !== 'versions') throw new Error(`This is not installed yet.\n\n${HELP}`);
  const place = new Place(dirname(dirname(here)));
  if (command === 'open') {
    if (rest[0] !== undefined) { await openElsewhere(rest[0], join(here, 'manage.js')); return 0; }
    return await openApp(settingFor(place), values.link ? await linkFrom(process.stdin) : '', say) ? 0 : 1;
  }
  if (command === 'remove') {
    const { data, openPort } = place.settingsFound ?? {};
    if (openPort !== undefined && await computer.closeFirewall(openPort, place) !== 'done') {
      const { close } = await computer.firewallByHand(openPort);
      if (close !== '') say(`The firewall still lets others in at port ${openPort}. An administrator can take that back:\n  ${close}`);
    }
    const trusted = new Known(usualAppFolder()).servers.filter((one) => one.authority !== null);
    if (trusted.length > 0) {
      const lines = trusted.map(({ origin, authority }) => `  ${new URL(origin).host}: ${computer.distrustByHand(authority ?? '') || 'in the settings of your browser'}`);
      say(`This account still trusts these certificates. The app takes them back if you remove Toastable there. By hand:\n${lines.join('\n')}`);
    }
    const { way } = place;
    await leaveInternet({ place, system }).catch(() => {});
    if (way !== null) say(`At Cloudflare the tunnel "${way.name}" and the entry for ${way.host} are left. Delete them there.`);
    await remove(place, system);
    await computer.removeFromDesktop(place);
    await computer.removeFromMenu(place);
    say(data === undefined ? 'Toastable is removed' : `Toastable is removed. The data is still in ${data}`);
    if (process.platform === 'win32') return REMOVED;
    place.dropRest();
    rmSync(join(place.folder, 'work'), { force: true });
    return 0;
  }
  const { data, keyFile } = place.settings;
  const onServer = (folder: string, ...given: string[]): number =>
    spawnSync(process.execPath, [join(here, 'server.js'), ...given, '--data', folder], { stdio: 'inherit', env: { ...process.env, ...(keyFile ? { TOASTABLE_KEY_FILE: keyFile } : {}) } }).status ?? 1;
  switch (command) {
    case 'run': {
      const end = new AbortController();
      for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => { end.abort(); });
      const isBelow = process.env[IS_BELOW] === '1';
      // Nobody else would end this one if the keeper above it is gone.
      if (isBelow) { process.on('disconnect', () => { end.abort(); }); process.channel?.unref(); }
      const ending = await run(place, { signal: end.signal, system, isBelow });
      if (ending === 'busy') say('Toastable is running already');
      if (ending !== 'next') return 0;
      return isBelow ? NEXT : await keepNext(place, { signal: end.signal });
    }
    case 'start':
      if (values.data !== undefined) { describe(await goOnWith({ place, system, say, warn }, answer)); return 0; }
      if (place.isRunning && place.state?.lack === undefined) say('Toastable is running already'); else describe(await alone(place, () => startAndWait({ place, system })));
      return 0;
    case 'stop': await alone(place, () => stop(place)); say('Toastable is stopped'); return 0;
    case 'status': {
      const state = place.isRunning ? place.state : null;
      const lack = state?.phase === 'running' ? null : lackOf(place);
      if (lack === null) describe(state); else say(lostTables(data, lack).message);
      return 0;
    }
    case 'restore': {
      const { from } = values;
      if (!from) throw new Error('Say where the backups are: --from <folder>');
      const done = await restoreBackup({ place, system, say, warn }, (folder) => onServer(folder, 'restore', '--from', resolve(from)) === 0);
      if (!done) return 1;
      say(`\nThe data from before is in ${done.before}. Nothing deletes it but you.\n`);
      describe(done.state);
      return 0;
    }
    default: {
      if (!FOR_SERVER.has(command)) throw new Error(HELP);
      for (const option of ['door-port', 'from', 'before'] as const) if (values[option] !== undefined) rest.push(`--${option}`, values[option]);
      return whileStopped({ place, system }, () => onServer(data, command, ...rest));
    }
  }
}

function describe(state: State | null): void {
  if (!state || state.phase === 'stopped') { say('Toastable is not running'); return; }
  if (state.phase !== 'running') { say(`Toastable is ${state.phase === 'waiting' ? `not running and tries again soon: ${state.problem ?? ''}` : 'starting'}`); return; }
  say(`Toastable ${state.version} runs at ${state.url ?? ''}`);
  if (state.setupCode) say(`If there is no admin yet, make the first one at ${state.url}/setup#${state.setupCode}`);
}

function describeRepair({ files, command, current, settings, autostart, copy, data, state }: Repaired): void {
  const back = [files && 'the program files', command && 'what starts it', current && 'which version runs', settings && 'where the tables are'].filter((one) => one !== false);
  say(`\n${back.length === 0 ? 'Nothing was missing or damaged' : `Put back: ${back.join(', ')}`}`);
  if (autostart === 'off') say('It doesn\'t start by itself, as before. With --autostart it does');
  say(`The tables are in ${data}${copy === null ? '' : `\nA copy of them from before is in ${copy}`}\n`);
  describe(state);
}

// `Toastable.exe` listens only until the window is open. Without this, the next word said after that would end the program.
for (const stream of [process.stdout, process.stderr]) stream.on('error', () => {});
// A file that was unpacked from a ZIP on a Mac or Linux may have lost its right to run.
if (process.platform !== 'win32') try { chmodSync(join(here, 'node'), 0o755); } catch { /* Not ours to change. */ }
main().then((code) => { process.exitCode = code; }, (error: unknown) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
