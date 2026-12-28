import { expect, it } from 'vitest';
import { h } from '../../src/window/html.ts';
import { tabCommand, windowCommand } from '../../src/window/browser.ts';
import { browsersHere } from '../../src/window/installed.ts';
import type { Machine } from '../../src/window/installed.ts';

const env = { SystemRoot: 'C:\\Windows', ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\zoe\\AppData\\Local' };
const URL_HERE = 'http://127.0.0.1:5000/a';
const machine = (platform: NodeJS.Platform, ...there: string[]): Machine => ({ platform, env, home: '/home/zoe', isThere: (path) => there.some((one) => path.endsWith(one)) });
const everything = (platform: NodeJS.Platform): Machine => ({ platform, env, home: '/home/zoe', isThere: () => true });
const USUAL = ['C:\\Windows\\System32\\rundll32.exe', 'url.dll,FileProtocolHandler', URL_HERE];

it('shows its own window in Edge or Chrome where they are, and else in the usual browser', () => {
  const on = (platform: NodeJS.Platform, ...there: string[]) => windowCommand(URL_HERE, machine(platform, ...there));
  expect(on('win32', 'msedge.exe', 'chrome.exe').slice(0, 2)).toEqual(['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', `--app=${URL_HERE}`]);
  expect(on('win32', 'Local\\Google\\Chrome\\Application\\chrome.exe')[0]).toBe('C:\\Users\\zoe\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe');
  // Firefox has no such windows.
  expect(on('win32', 'firefox.exe')).toEqual(USUAL);
  expect(on('linux', '/chromium')[0]).toBe('/usr/bin/chromium');
  expect(on('darwin', 'Google Chrome').slice(0, 2)).toEqual(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', `--app=${URL_HERE}`]);
  expect(on('darwin')).toEqual(['/usr/bin/open', URL_HERE]);
});
it('opens ShareTable in an ordinary tab: in the usual browser, or in the one that was chosen as long as it is there', () => {
  // Whatever else is on the computer.
  expect(tabCommand(URL_HERE, null, everything('win32'))).toEqual(USUAL);
  expect(tabCommand(URL_HERE, 'firefox', machine('win32', 'firefox.exe', 'msedge.exe'))).toEqual(['C:\\Program Files (x86)\\Mozilla Firefox\\firefox.exe', URL_HERE]);
  expect(tabCommand(URL_HERE, 'firefox', machine('win32', 'msedge.exe'))).toEqual(USUAL);
  expect(tabCommand(URL_HERE, null, everything('darwin'))).toEqual(['/usr/bin/open', URL_HERE]);
  expect(tabCommand(URL_HERE, 'safari', everything('darwin'))).toEqual(['/usr/bin/open', '-a', '/Applications/Safari.app', URL_HERE]);
  expect(tabCommand(URL_HERE, null, everything('linux'))).toEqual(['/usr/bin/xdg-open', URL_HERE]);
  expect(tabCommand(URL_HERE, 'firefox', machine('linux', '/snap/bin/firefox'))).toEqual(['/snap/bin/firefox', URL_HERE]);
});
it('knows which browsers are there', () => {
  expect(browsersHere(machine('win32', 'chrome.exe', 'Vivaldi\\Application\\vivaldi.exe'))).toEqual(['chrome', 'vivaldi']);
  expect(browsersHere(everything('win32'))).toEqual(['chrome', 'edge', 'firefox', 'brave', 'opera', 'vivaldi']);
  expect(browsersHere(machine('linux'))).toEqual([]);
  expect(browsersHere(everything('linux'))).toEqual(['chrome', 'edge', 'firefox', 'brave', 'opera', 'vivaldi', 'chromium']);
  expect(browsersHere(machine('darwin', 'Safari', 'Firefox'))).toEqual(['firefox', 'safari']);
});
it.each([
  // From the system, Snap (two places) and Flatpak (for all and for one account).
  ['linux', 'firefox', '/usr/bin/firefox'], ['linux', 'firefox', '/snap/bin/firefox'], ['linux', 'chromium', '/var/lib/snapd/snap/bin/chromium'],
  ['linux', 'firefox', '/var/lib/flatpak/exports/bin/org.mozilla.firefox'], ['linux', 'chrome', '/home/zoe/.local/share/flatpak/exports/bin/com.google.Chrome'],
  ['darwin', 'chrome', '/home/zoe/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'], ['darwin', 'safari', '/System/Cryptexes/App/System/Applications/Safari.app/Contents/MacOS/Safari'],
] as const)('finds and starts a browser of %s: %s in %s', (platform, browser, program) => {
  const here: Machine = { platform, env, home: '/home/zoe', isThere: (path) => path === program };
  expect(browsersHere(here)).toEqual([browser]);
  expect(tabCommand(URL_HERE, browser, here)).toEqual(platform === 'darwin' ? ['/usr/bin/open', '-a', program.replace(/\/Contents.*/, ''), URL_HERE] : [program, URL_HERE]);
});
it('opens nothing but web addresses', () => {
  for (const command of [(url: string) => windowCommand(url, everything('win32')), (url: string) => tabCommand(url, null, everything('win32')), (url: string) => tabCommand(url, 'chrome', everything('win32'))]) {
    for (const url of ['file:///C:/Windows/System32/calc.exe', 'javascript:alert(1)', 'ms-settings:', '--gpu-launcher=calc']) expect(() => command(url), url).toThrow();
    expect(command('https://studio.local:4343/a b" --x').join('|')).toContain('https://studio.local:4343/a%20b%22%20--x');
  }
});
it('keeps text that people or servers wrote a text', () => {
  expect(h('a', { href: '"><script>', hidden: true, title: null }, '<img src=x>', h('b', {}, 'a & b'), null).text).toBe('<a href="&#34;&#62;&#60;script&#62;" hidden>&#60;img src=x&#62;<b>a &#38; b</b></a>');
});
