import { X509Certificate } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import type { Place } from '../place.ts';
import { openTab, showWindow } from '../window/browser.ts';
import { browsersHere } from '../window/installed.ts';
import { withCertificateFile } from './certificateFile.ts';
import { needPort } from './computer.ts';
import type { Computer } from './computer.ts';
import { runProgram } from './run.ts';
import type { Run } from './run.ts';
import { startAlone } from './system.ts';
import { usualBrowser } from './usualBrowser.ts';

/*
 * Never tried: written without such a computer at hand.
 */
/** The rights as well: writing a file that is there leaves those it has. */
const put = (file: string, text: string, mode = 0o644): void => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text, { mode }); chmodSync(file, mode); };
const isSame = (file: string, text: string): boolean => { try { return readFileSync(file, 'utf8') === text; } catch { return false; } };
/** For a shell, whatever stands in it. */
const quoted = (text: string): string => `'${text.replaceAll("'", "'\\''")}'`;

const inBrowsers = (run: Run, platform: 'darwin' | 'linux', home: string): Pick<Computer, 'showWindow' | 'openTab' | 'browsers' | 'usualBrowser'> => ({
  showWindow, openTab, browsers: () => browsersHere(), usualBrowser: () => usualBrowser(run, platform, home),
});

const loginKeychain = join(homedir(), 'Library', 'Keychains', 'login.keychain-db');
const macScript = ({ command }: Pick<Place, 'command'>): string => `#!/bin/sh\nexec ${quoted(command)} open\n`;
const macInfo = (): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>local.sharetable.app</string>
  <key>CFBundleName</key><string>ShareTable</string>
  <key>CFBundleExecutable</key><string>ShareTable</string>
  <key>CFBundlePackageType</key><string>APPL</string>
</dict></plist>
`;
export const macComputer = (run: Run = runProgram, home = homedir()): Computer => {
  const macApp = join(home, 'Applications', 'ShareTable.app');
  const macStart = join(macApp, 'Contents', 'MacOS', 'ShareTable');
  return {
    // The Mac asks by itself when a program first listens, if its firewall is on.
    firewall: 'none', hasOpened: () => Promise.resolve(null), openFirewall: () => Promise.resolve('done'), closeFirewall: () => Promise.resolve('done'),
    firewallByHand: () => Promise.resolve({ name: null, open: '', close: '' }),
    // Only for connections, not for mail or programs. The Mac asks for the password of the account.
    trust: (pem) => withCertificateFile(pem, async (file) => ((await run('/usr/bin/security', ['add-trusted-cert', '-r', 'trustRoot', '-p', 'ssl', '-k', loginKeychain, file])).code === 0 ? 'done' : 'refused')),
    distrust: (pem) => withCertificateFile(pem, async (file) => {
      const { code } = await run('/usr/bin/security', ['remove-trusted-cert', file]);
      await run('/usr/bin/security', ['delete-certificate', '-Z', new X509Certificate(pem).fingerprint.replaceAll(':', ''), loginKeychain]);
      return code === 0 ? 'done' : 'refused';
    }),
    distrustByHand: (pem) => `security delete-certificate -Z ${new X509Certificate(pem).fingerprint.replaceAll(':', '')} ${quoted(loginKeychain)}`,
    addToMenu(place) {
      put(join(macApp, 'Contents', 'Info.plist'), macInfo());
      put(macStart, macScript(place), 0o755);
      return Promise.resolve();
    },
    removeFromMenu(place) { if (isSame(macStart, macScript(place))) rmSync(macApp, { recursive: true, force: true }); return Promise.resolve(); },
    // Writing into the folder of the desktop makes a Mac ask for a right, and it lets no program change the Dock.
    desktop: 'dock', hasDesktopIcon: () => Promise.resolve(false), addToDesktop: () => { startAlone(['/usr/bin/open', '-R', macApp], homedir()); return Promise.resolve(); }, removeFromDesktop: () => Promise.resolve(),
    ...inBrowsers(run, 'darwin', home), showFolder: (path) => { startAlone(['/usr/bin/open', path], homedir()); },
  };
};

/** Such a file has two layers of rules, first those of a text, then those of a command. `%u` is the link, if there is one. */
export const desktopFile = ({ command }: Pick<Place, 'command'>): string => `[Desktop Entry]
Type=Application
Name=ShareTable
Exec="${command.replace(/[\\"`$]/g, '\\$&').replaceAll('\\', '\\\\').replaceAll('%', '%%')}" open %u
Terminal=false
Categories=Office;
MimeType=x-scheme-handler/sharetable;
`;

/** What has to be typed for the two firewalls that most have. Only looked at: changing them needs an administrator. */
const LINUX_FIREWALLS = {
  ufw: (port: number) => ({ name: 'ufw', open: `sudo ufw allow ${port}/tcp`, close: `sudo ufw delete allow ${port}/tcp` }),
  firewalld: (port: number) => ({
    name: 'firewalld', open: `sudo firewall-cmd --permanent --add-port=${port}/tcp && sudo firewall-cmd --reload`, close: `sudo firewall-cmd --permanent --remove-port=${port}/tcp && sudo firewall-cmd --reload`,
  }),
};
/** Both can be asked without an administrator: one is a service, the other has its switch in a file. */
async function firewallOn(run: Run, etc: string): Promise<keyof typeof LINUX_FIREWALLS | null> {
  let settings = '';
  try { settings = readFileSync(join(etc, 'ufw', 'ufw.conf'), 'utf8'); } catch { /* It isn't here. */ }
  if (/^\s*ENABLED\s*=\s*"?yes/im.test(settings)) return 'ufw';
  return (await run('systemctl', ['is-active', '--quiet', 'firewalld'])).code === 0 ? 'firewalld' : null;
}
/** `etc`: tests have one of their own. */
export const linuxComputer = (run: Run = runProgram, home = homedir(), etc = '/etc'): Computer => {
  const menuFile = join(home, '.local', 'share', 'applications', 'sharetable.desktop');
  /** People may have it in their own language, or none at all: then the answer is the home folder. */
  async function desktopIcon(): Promise<string | null> {
    const { code, said } = await run('xdg-user-dir', ['DESKTOP']);
    const folder = code === 0 && isAbsolute(said) ? said : join(home, 'Desktop');
    return resolve(folder) !== resolve(home) && existsSync(folder) ? join(folder, 'sharetable.desktop') : null;
  }
  return {
    // There is a different one on every Linux, and often none.
    firewall: 'byHand', hasOpened: () => Promise.resolve(null), openFirewall: () => Promise.resolve('byHand'), closeFirewall: () => Promise.resolve('byHand'),
    async firewallByHand(port) { const on = await firewallOn(run, etc); return on === null ? { name: null, open: '', close: '' } : LINUX_FIREWALLS[on](needPort(port)); },
    // Every browser has a list of its own here, and none of them has a safe way in for another program.
    trust: () => Promise.resolve('byHand'), distrust: () => Promise.resolve('byHand'), distrustByHand: () => '',
    async addToMenu(place) {
      put(menuFile, desktopFile(place));
      await run('xdg-mime', ['default', 'sharetable.desktop', 'x-scheme-handler/sharetable']);
    },
    removeFromMenu(place) { if (isSame(menuFile, desktopFile(place))) rmSync(menuFile, { force: true }); return Promise.resolve(); },
    desktop: 'icon', hasDesktopIcon: async (place) => { const icon = await desktopIcon(); return icon !== null && isSame(icon, desktopFile(place)); },
    async addToDesktop(place) {
      const icon = await desktopIcon();
      if (icon === null) throw new Error('This account has no folder for a desktop');
      put(icon, desktopFile(place), 0o755);
      // GNOME starts it only with this mark. Others don't know it, or have no `gio`; they may ask the person once.
      await run('gio', ['set', icon, 'metadata::trusted', 'true']);
    },
    async removeFromDesktop(place) { const icon = await desktopIcon(); if (icon !== null && isSame(icon, desktopFile(place))) rmSync(icon, { force: true }); },
    ...inBrowsers(run, 'linux', home), showFolder: (path) => { startAlone(['xdg-open', path], homedir()); },
  };
};
