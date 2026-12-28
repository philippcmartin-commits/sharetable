import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { Run } from '../src/systems/run.ts';
import { runProgram } from '../src/systems/run.ts';
import { usualBrowser } from '../src/systems/usualBrowser.ts';
import { browsersHere, isBrowser } from '../src/window/installed.ts';
import { folder } from './world.ts';

/** What the system would say, on whichever one this runs. */
async function told(platform: NodeJS.Platform, said: string, code = 0) {
  const ran: string[][] = [];
  const run: Run = (program, args) => { ran.push([program.replace(/^.*[\\/]/, ''), ...args]); return Promise.resolve({ code, said }); };
  return { browser: await usualBrowser(run, platform, '/Users/zoe'), ran };
}

it.each([
  ['ChromeHTML', 'chrome'], ['MSEdgeHTM', 'edge'], ['FirefoxURL-308046B0AF4A39CB', 'firefox'], ['BraveHTML', 'brave'], ['OperaStable', 'opera'], ['VivaldiHTM.ABC', 'vivaldi'],
  ['AppXq0fevzme2pys62n3e0fbqa7peapykr8v', null], ['ChromiumHTM', null],
])('Windows: %s is %s', async (progId, browser) => {
  const key = 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice';
  const { browser: found, ran } = await told('win32', `${key.replace('HKCU', 'HKEY_CURRENT_USER')}\r\n    ProgId    REG_SZ    ${progId}`);
  expect(found).toBe(browser);
  // Nothing is written.
  expect(ran).toEqual([['reg.exe', 'query', key, '/v', 'ProgId']]);
});

const chosen = (name: string): object[] => [{ LSHandlerContentType: 'public.html', LSHandlerRoleAll: 'org.other' }, { LSHandlerURLScheme: 'mailto', LSHandlerRoleAll: 'com.google.chrome' }, { LSHandlerURLScheme: 'https', LSHandlerRoleAll: name, LSHandlerPreferredVersions: { LSHandlerRoleAll: '-' } }];
it.each([
  ['com.google.chrome', 'chrome'], ['com.google.Chrome', 'chrome'], ['com.microsoft.edgemac', 'edge'], ['org.mozilla.firefox', 'firefox'], ['com.brave.Browser', 'brave'],
  ['com.operasoftware.Opera', 'opera'], ['com.vivaldi.Vivaldi', 'vivaldi'], ['com.apple.safari', 'safari'], ['company.thebrowser.browser', null],
])('Mac: %s is %s', async (name, browser) => {
  const { browser: found, ran } = await told('darwin', JSON.stringify(chosen(name)));
  expect(found).toBe(browser);
  expect(ran).toEqual([['plutil', '-extract', 'LSHandlers', 'json', '-o', '-', '/Users/zoe/Library/Preferences/com.apple.LaunchServices/com.apple.launchservices.secure.plist']]);
});
it('Mac: it is Safari as long as nobody has chosen another one', async () => { expect((await told('darwin', JSON.stringify(chosen('x').slice(0, 2)))).browser).toBe('safari'); });

it.each([
  ['google-chrome.desktop', 'chrome'], ['com.google.Chrome.desktop', 'chrome'], ['microsoft-edge.desktop', 'edge'], ['firefox.desktop', 'firefox'], ['firefox_firefox.desktop', 'firefox'], ['org.mozilla.firefox.desktop', 'firefox'],
  ['firefox-esr.desktop', 'firefox'], ['brave-browser.desktop', 'brave'], ['com.brave.Browser.desktop', 'brave'], ['opera_opera.desktop', 'opera'], ['vivaldi-stable.desktop', 'vivaldi'], ['chromium_chromium.desktop', 'chromium'],
  ['org.chromium.Chromium.desktop', 'chromium'], ['org.gnome.Epiphany.desktop', null], ['', null], ['firefox', null], ['xdg-settings: something about opera is odd\nfirefox.desktop', 'firefox'],
])('Linux: %j is %s', async (file, browser) => {
  const { browser: found, ran } = await told('linux', `${file}\n`);
  expect(found).toBe(browser);
  expect(ran).toEqual([['xdg-settings', 'get', 'default-web-browser']]);
});

it.each(['win32', 'darwin', 'linux'] as const)('%s: nobody can tell if the system says nothing, or something else', async (platform) => {
  for (const [said, code] of [['ERROR: The system was unable to find the specified registry key or value.', 1], ['', -1], ['', 0], ['{}', 0], ['[null, 7', 0]] as const) expect([said, (await told(platform, said, code)).browser]).toEqual([said, null]);
  expect((await told(platform, ' ProgId REG_SZ ChromeHTML google-chrome.desktop', 1)).browser).toBeNull();
});
it.runIf(process.platform === 'darwin')('Mac: a real one reads such a list', async () => {
  const home = folder();
  const lists = join(home, 'Library/Preferences/com.apple.LaunchServices');
  mkdirSync(lists, { recursive: true });
  const entry = '<dict><key>LSHandlerRoleAll</key><string>org.mozilla.firefox</string><key>LSHandlerURLScheme</key><string>https</string></dict>';
  writeFileSync(join(lists, 'com.apple.launchservices.secure.plist'), `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>LSHandlers</key><array>${entry}</array></dict></plist>`);
  expect(await usualBrowser(runProgram, 'darwin', home)).toBe('firefox');
});
it('asks the real system here, whichever it is', async () => {
  const found = await usualBrowser(runProgram, process.platform, homedir());
  expect(found === null || isBrowser(found)).toBe(true);
  if (process.platform === 'darwin') expect(browsersHere()).toContain('safari');
});
