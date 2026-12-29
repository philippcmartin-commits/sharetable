import { X509Certificate } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { withCertificateFile } from './certificateFile.ts';
import { needPort } from './computer.ts';
import type { Computer } from './computer.ts';
import type { Place } from '../place.ts';
import { startAlone } from './system.ts';
import { must, runProgram } from './run.ts';
import type { Run } from './run.ts';
import { inSystem } from './windows.ts';
import { openTab, showWindow } from '../window/browser.ts';
import { usualBrowser } from './usualBrowser.ts';
import { browsersHere } from '../window/installed.ts';

const SCHEME = 'HKCU\\Software\\Classes\\sharetable';
/** "Installed apps" in the settings of Windows, for this account. */
const LISTED = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ShareTable';
const OPEN = '\\shell\\open\\command';
const opens = (launcher: string): string => `"${launcher}" "%1"`;
const menuLink = (): string => join(process.env['APPDATA'] ?? join(homedir(), 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'ShareTable.lnk');
/** The same in `../../windows/Launcher.cs`, which makes it. */
const ruleName = (port: number): string => `ShareTable-${needPort(port)}`;
const thumbprint = (pem: string): string => new X509Certificate(pem).fingerprint.replaceAll(':', '');

/** We may know a folder by a short name (`RUNNER~1`), and Windows writes its real one into the link. */
const realName = (folder: string): string => { try { return realpathSync.native(folder); } catch { return folder; } };
/** Such a file has the folder in it that the program begins in. Windows writes its length before it, so one whose name only begins the same is another. */
const leadsTo = (link: string, folder: string): boolean => {
  const written = (name: string): Buffer => { const length = Buffer.alloc(2); length.writeUInt16LE(name.length); return Buffer.concat([length, Buffer.from(name, 'utf16le')]); };
  try { const file = readFileSync(link); return [folder, realName(folder)].some((name) => file.includes(written(name))); } catch { return false; }
};

/** `ShareTable.exe` asks for the administrator: it starts Windows' own `netsh.exe` with fixed words and the number, so nothing from a folder of the person ever runs with these rights. */
export const windowsComputer = (run: Run = runProgram): Computer => {
  const hasRule = async (port: number): Promise<boolean> => (await run(inSystem('netsh.exe'), ['advfirewall', 'firewall', 'show', 'rule', `name=${ruleName(port)}`])).code === 0;
  let asked: Promise<string | null> | null = null;
  /** Where the desktop is: somebody may have moved it, for example into OneDrive. null: it can't be asked for. */
  const desktopLink = ({ launcher }: Place): Promise<string | null> => (!existsSync(launcher) ? Promise.resolve(null)
    : asked ??= run(launcher, ['desktop']).then(({ code, said }) => (code === 0 && isAbsolute(said) ? join(said, 'ShareTable.lnk') : null)));
  const hasDesktopIcon = async (place: Place): Promise<boolean> => { const link = await desktopLink(place); return link !== null && leadsTo(link, place.folder); };
  return {
    desktop: 'icon', hasDesktopIcon,
    async addToDesktop(place) {
      const link = await desktopLink(place);
      if (link === null) throw new Error('Windows didn’t say where the desktop is');
      await must(run, place.launcher, 'link', link);
    },
    async removeFromDesktop(place) { const link = await desktopLink(place); if (link !== null && await hasDesktopIcon(place)) rmSync(link, { force: true }); },
    firewall: 'asks', hasOpened: hasRule,
    async openFirewall(port, place) {
      if (await hasRule(port)) return 'done';
      return existsSync(place.launcher) ? ((await run(place.launcher, ['firewall-open', String(port)])).code === 0 ? 'done' : 'refused') : 'byHand';
    },
    async closeFirewall(port, place) {
      if (!(await hasRule(port))) return 'done';
      return existsSync(place.launcher) ? ((await run(place.launcher, ['firewall-close', String(port)])).code === 0 ? 'done' : 'refused') : 'byHand';
    },
    firewallByHand: async (port) => ({
      name: 'Windows',
      open: `netsh advfirewall firewall add rule name=${ruleName(port)} dir=in action=allow protocol=TCP localport=${port} profile=private`,
      close: `netsh advfirewall firewall delete rule name=${ruleName(port)}`,
    }),
    // Windows shows the certificate and asks. "No" and a rule of a company against it end the same way.
    trust: (pem) => withCertificateFile(pem, async (file) => ((await run(inSystem('certutil.exe'), ['-user', '-addstore', 'Root', file])).code === 0 ? 'done' : 'refused')),
    distrust: async (pem) => ((await run(inSystem('certutil.exe'), ['-user', '-delstore', 'Root', thumbprint(pem)])).code === 0 ? 'done' : 'refused'),
    distrustByHand: (pem) => `certutil -user -delstore Root ${thumbprint(pem)}`,
    async addToMenu({ folder, launcher }) {
      if (!existsSync(launcher)) return;
      await must(run, launcher, 'link', menuLink());
      const reg = (key: string, ...value: string[]): Promise<void> => must(run, inSystem('reg.exe'), 'add', key, ...value, '/f');
      // It only opens the app, which asks first. Without a version, because an update with a command doesn't come by here.
      for (const [name, value] of [['DisplayName', 'ShareTable'], ['DisplayIcon', launcher], ['InstallLocation', folder], ['UninstallString', `"${launcher}" remove`]] as const) await reg(LISTED, '/v', name, '/d', value);
      for (const name of ['NoModify', 'NoRepair']) await reg(LISTED, '/v', name, '/t', 'REG_DWORD', '/d', '1');
      await reg(SCHEME, '/ve', '/d', 'URL:ShareTable');
      await reg(SCHEME, '/v', 'URL Protocol', '/d', '');
      await reg(`${SCHEME}${OPEN}`, '/ve', '/d', opens(launcher));
    },
    async removeFromMenu({ launcher }) {
      // Compared by `reg.exe` itself, which answers in the old letters of the console.
      const isOurs = await run(inSystem('reg.exe'), ['query', `${SCHEME}${OPEN}`, '/f', opens(launcher), '/d', '/e']);
      if (isOurs.code !== 0) return;
      await must(run, inSystem('reg.exe'), 'delete', SCHEME, '/f');
      await run(inSystem('reg.exe'), ['delete', LISTED, '/f']);
      rmSync(menuLink(), { force: true });
    },
    showWindow, openTab, browsers: () => browsersHere(), usualBrowser: () => usualBrowser(run, 'win32', homedir()),
    showFolder: (path) => { startAlone([join(process.env['SystemRoot'] ?? 'C:\\Windows', 'explorer.exe'), path], homedir()); },
  };
};
