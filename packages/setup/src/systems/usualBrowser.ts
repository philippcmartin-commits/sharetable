import type { BrowserName } from '../window/installed.ts';
import type { Run } from './run.ts';
import { inSystem } from './windows.ts';

/** What somebody chose in the settings of Windows. On a new account nobody has yet, and the key is missing. */
const CHOSEN = 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice';
/** The same on a Mac: the list of LaunchServices, for this account. */
const HANDLERS = 'Library/Preferences/com.apple.LaunchServices/com.apple.launchservices.secure.plist';

const starting = (begins: readonly (readonly [string, BrowserName])[], name: string): BrowserName | null => begins.find(([begin]) => name.startsWith(begin))?.[1] ?? null;
/** `ChromeHTML`, `MSEdgeHTM`, `FirefoxURL-308046B0AF4A39CB`. */
const byProgId = (said: string): BrowserName | null => starting(
  [['Chrome', 'chrome'], ['MSEdge', 'edge'], ['Firefox', 'firefox'], ['Brave', 'brave'], ['Opera', 'opera'], ['Vivaldi', 'vivaldi']], /\sProgId\s+REG_SZ\s+(\S+)/.exec(said)?.[1] ?? '',
);
/** Only a browser that somebody chose stands in the list. A Mac without a choice opens Safari. */
function byHandlers(said: string): BrowserName | null {
  let handlers: unknown;
  try { handlers = JSON.parse(said); } catch { return null; }
  if (!Array.isArray(handlers)) return null;
  const isHttps = (one: unknown): one is Record<string, unknown> => typeof one === 'object' && one !== null && (one as Record<string, unknown>)['LSHandlerURLScheme'] === 'https';
  const chosen = handlers.find(isHttps);
  if (!chosen) return 'safari';
  return starting([
    ['com.google.chrome', 'chrome'], ['com.microsoft.edgemac', 'edge'], ['org.mozilla.firefox', 'firefox'], ['com.brave.browser', 'brave'], ['com.operasoftware.opera', 'opera'],
    ['com.vivaldi.vivaldi', 'vivaldi'], ['org.chromium.chromium', 'chromium'], ['com.apple.safari', 'safari'],
  ], String(chosen['LSHandlerRoleAll'] ?? '').toLowerCase());
}
/** `google-chrome.desktop`, `firefox_firefox.desktop` from Snap, `org.mozilla.firefox.desktop` from Flatpak. */
function byDesktopFile(said: string): BrowserName | null {
  // Warnings may stand around it.
  const file = /^\S+\.desktop$/m.exec(said)?.[0].toLowerCase() ?? '';
  return ([['google[-.]chrome', 'chrome'], ['microsoft[-.]edge', 'edge'], ['firefox', 'firefox'], ['brave', 'brave'], ['opera', 'opera'], ['vivaldi', 'vivaldi'], ['chromium', 'chromium']] as const)
    .find(([sign]) => new RegExp(`(?:^|[._-])${sign}`).test(file))?.[1] ?? null;
}

/**
 * Which browser this computer opens websites with. Only read, never changed. null: nobody can tell, or it is one we don't know. Then it opens all the same, only its
 * name isn't said. For a Mac and Linux written without such a computer at hand.
 */
export async function usualBrowser(run: Run, platform: NodeJS.Platform, home: string): Promise<BrowserName | null> {
  const [read, program, args]: [(said: string) => BrowserName | null, string, string[]] = platform === 'win32' ? [byProgId, inSystem('reg.exe'), ['query', CHOSEN, '/v', 'ProgId']]
    : platform === 'darwin' ? [byHandlers, '/usr/bin/plutil', ['-extract', 'LSHandlers', 'json', '-o', '-', `${home}/${HANDLERS}`]]
      : [byDesktopFile, 'xdg-settings', ['get', 'default-web-browser']];
  const { code, said } = await run(program, args);
  return code === 0 ? read(said) : null;
}
