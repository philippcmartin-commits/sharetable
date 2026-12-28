import { existsSync } from 'node:fs';
import { homedir } from 'node:os';

/** Names of products, the same in every language. */
export const BROWSERS = { chrome: 'Chrome', edge: 'Edge', firefox: 'Firefox', brave: 'Brave', opera: 'Opera', vivaldi: 'Vivaldi', chromium: 'Chromium', safari: 'Safari' } as const;
export type BrowserName = keyof typeof BROWSERS;
export const isBrowser = (value: unknown): value is BrowserName => typeof value === 'string' && Object.hasOwn(BROWSERS, value);
const NAMES = Object.keys(BROWSERS) as BrowserName[];

const ON_WINDOWS: Partial<Record<BrowserName, readonly string[]>> = {
  chrome: ['Google\\Chrome\\Application\\chrome.exe'], edge: ['Microsoft\\Edge\\Application\\msedge.exe'], firefox: ['Mozilla Firefox\\firefox.exe'],
  brave: ['BraveSoftware\\Brave-Browser\\Application\\brave.exe'], opera: ['Programs\\Opera\\opera.exe', 'Opera\\opera.exe'], vivaldi: ['Vivaldi\\Application\\vivaldi.exe'],
};
const ON_MAC: Partial<Record<BrowserName, string>> = {
  chrome: 'Google Chrome', edge: 'Microsoft Edge', firefox: 'Firefox', brave: 'Brave Browser', opera: 'Opera', vivaldi: 'Vivaldi', chromium: 'Chromium', safari: 'Safari',
};
/** `names`: of the program, as a package of the system or of Snap installs it. `flatpak`: what Flatpak calls it. */
const ON_LINUX: Partial<Record<BrowserName, { names: readonly string[]; flatpak: string }>> = {
  chrome: { names: ['google-chrome-stable', 'google-chrome'], flatpak: 'com.google.Chrome' }, edge: { names: ['microsoft-edge-stable', 'microsoft-edge'], flatpak: 'com.microsoft.Edge' },
  firefox: { names: ['firefox', 'firefox-esr'], flatpak: 'org.mozilla.firefox' }, brave: { names: ['brave-browser', 'brave'], flatpak: 'com.brave.Browser' },
  opera: { names: ['opera'], flatpak: 'com.opera.Opera' }, vivaldi: { names: ['vivaldi-stable', 'vivaldi'], flatpak: 'com.vivaldi.Vivaldi' },
  chromium: { names: ['chromium', 'chromium-browser'], flatpak: 'org.chromium.Chromium' },
};
const LINUX_FOLDERS = ['/usr/bin', '/snap/bin', '/var/lib/snapd/snap/bin'];
/** Since macOS 13 Safari lies in a part of the system of its own. */
const MAC_SYSTEM = '/System/Cryptexes/App/System/Applications';

/** The computer as far as browsers go, as a value: so what is decided for each system can be tested on any other. */
export interface Machine { platform: NodeJS.Platform; env: NodeJS.ProcessEnv; home: string; isThere: (path: string) => boolean }
export const thisMachine = (): Machine => ({ platform: process.platform, env: process.env, home: homedir(), isThere: existsSync });

function placesOf(browser: BrowserName, { platform, env, home }: Machine): string[] {
  if (platform === 'win32') {
    const roots = [env['ProgramFiles(x86)'], env['ProgramFiles'], env['LOCALAPPDATA']].filter((root) => root !== undefined);
    return (ON_WINDOWS[browser] ?? []).flatMap((below) => roots.map((root) => `${root}\\${below}`));
  }
  if (platform === 'darwin') {
    const name = ON_MAC[browser];
    return name === undefined ? [] : ['/Applications', `${home}/Applications`, MAC_SYSTEM].map((folder) => `${folder}/${name}.app/Contents/MacOS/${name}`);
  }
  const { names, flatpak } = ON_LINUX[browser] ?? {};
  // Flatpak puts a small script there for each program. It takes addresses like the program itself.
  const packed = flatpak === undefined ? [] : ['/var/lib/flatpak', `${home}/.local/share/flatpak`].map((folder) => `${folder}/exports/bin/${flatpak}`);
  return [...(names ?? []).flatMap((name) => LINUX_FOLDERS.map((folder) => `${folder}/${name}`)), ...packed];
}
/** Its program. null: it isn't on this computer, or not in one of its usual places. */
export const programOf = (browser: BrowserName, machine: Machine): string | null => placesOf(browser, machine).find(machine.isThere) ?? null;
export const browsersHere = (machine = thisMachine()): BrowserName[] => NAMES.filter((one) => programOf(one, machine) !== null);
