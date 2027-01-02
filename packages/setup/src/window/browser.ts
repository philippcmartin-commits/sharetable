import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { programOf, thisMachine } from './installed.ts';
import type { BrowserName, Machine } from './installed.ts';
import { keepIcon } from './windowIcon.ts';

type Command = [program: string, ...args: string[]];
const SIZE = '--window-size=860,820';
/** These show a page in a window without an address bar. Best first. */
const FOR_WINDOWS: Partial<Record<NodeJS.Platform, readonly BrowserName[]>> = { win32: ['edge', 'chrome'], linux: ['chrome', 'chromium', 'edge'] };
const ELSEWHERE: readonly BrowserName[] = ['chrome', 'edge', 'chromium'];

/** The address becomes a part of a command, so it is nothing but an address. */
export function webAddress(url: string): string {
  const { protocol, href } = new URL(url);
  if (protocol !== 'http:' && protocol !== 'https:') throw new Error(`${protocol} is no address for a browser`);
  return href;
}
/** An ordinary tab. null: in the browser that this computer opens websites with. */
export function tabCommand(url: string, browser: BrowserName | null, machine = thisMachine()): Command {
  const { platform, env } = machine;
  const href = webAddress(url);
  const program = browser === null ? null : programOf(browser, machine);
  if (platform === 'darwin') return ['/usr/bin/open', ...(program === null ? [] : ['-a', program.replace(/\/Contents\/.*$/, '')]), href];
  if (program !== null) return [program, href];
  return platform === 'win32' ? [`${env['SystemRoot'] ?? 'C:\\Windows'}\\System32\\rundll32.exe`, 'url.dll,FileProtocolHandler', href] : ['/usr/bin/xdg-open', href];
}
export function windowCommand(url: string, machine = thisMachine()): Command {
  const href = webAddress(url);
  const program = (FOR_WINDOWS[machine.platform] ?? ELSEWHERE).map((one) => programOf(one, machine)).find((one) => one !== null);
  return program === undefined ? tabCommand(href, null, machine) : [program, `--app=${href}`, SIZE];
}

/** Starts a browser that goes on when this program ends. Not from this folder, which may have to be deleted. false: it couldn't be started. */
const start = ([program, ...args]: Command): Promise<boolean> => new Promise((done) => {
  const browser = spawn(program, args, { cwd: homedir(), detached: true, stdio: 'ignore', windowsHide: false });
  browser.on('spawn', () => { done(true); }).on('error', () => { done(false); }).unref();
});
export function showWindow(url: string): void { void keepIcon().then(() => start(windowCommand(url))); }
export const openTab = (url: string, browser: BrowserName | null): Promise<boolean> => start(tabCommand(url, browser));
