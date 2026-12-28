import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Language } from '../../../shared/src/language/languages.ts';
import { isLanguage } from '../../../shared/src/language/languages.ts';
import { isBrowser } from '../window/installed.ts';
import type { BrowserName } from '../window/installed.ts';

/** What a new ShareTable here is for, as it was said when it was made. */
export const USES = ['me', 'others', 'always', 'public'] as const;
export type Use = (typeof USES)[number];
/** A ShareTable that this computer has been connected to. `authority`: its certificate, if one was installed for it. */
export interface KnownServer { origin: string; others: string[]; authority: string | null }
interface Kept { language: Language | null; use: Use | null; browser: BrowserName | null; desktop: boolean; servers: KnownServer[] }

const MOST_SERVERS = 50;
const EMPTY: Kept = { language: null, use: null, browser: null, desktop: false, servers: [] };

/** The folder of the app, apart from the program and from the data of a server. */
export function usualAppFolder(platform = process.platform, env = process.env): string {
  if (platform === 'win32') return join(env['LOCALAPPDATA'] ?? join(homedir(), 'AppData', 'Local'), 'ShareTable app');
  return platform === 'darwin' ? join(homedir(), 'Library', 'Application Support', 'ShareTable app') : join(env['XDG_CONFIG_HOME'] ?? join(homedir(), '.config'), 'sharetable-app');
}

/**
 * What the app remembers: addresses, certificates (which are public), the language, the browser to open, whether an icon on the desktop is wanted. Never an invite, a password or a session: those stay with
 * the browser. The file could have been changed by anybody who may write here, so what doesn't look right is left out.
 */
export class Known {
  readonly folder: string;
  constructor(folder: string) { this.folder = folder; }
  get #file(): string { return join(this.folder, 'app.json'); }

  get #kept(): Kept {
    let read: Partial<Record<keyof Kept, unknown>> | null = null;
    try { if (existsSync(this.#file)) read = JSON.parse(readFileSync(this.#file, 'utf8')) as Partial<Record<keyof Kept, unknown>> | null; } catch { /* Then it is empty: everything in it can be entered again. */ }
    if (typeof read !== 'object' || read === null) return EMPTY;
    const { language, use, browser, desktop, servers } = read;
    return {
      language: isLanguage(language) ? language : null, use: USES.find((one) => one === use) ?? null, browser: isBrowser(browser) ? browser : null, desktop: desktop === true,
      servers: Array.isArray(servers) ? servers.filter(isServer).slice(0, MOST_SERVERS) : [],
    };
  }
  #keep(changed: Partial<Kept>): void {
    const next = { ...this.#kept, ...changed };
    mkdirSync(this.folder, { recursive: true, mode: 0o700 });
    writeFileSync(`${this.#file}.new`, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
    renameSync(`${this.#file}.new`, this.#file);
  }

  get language(): Language | null { return this.#kept.language; }
  set language(language: Language) { this.#keep({ language }); }
  get use(): Use | null { return this.#kept.use; }
  set use(use: Use) { this.#keep({ use }); }
  /** What ShareTable opens with. null: with the browser that this computer uses for websites. */ get browser(): BrowserName | null { return this.#kept.browser; }
  set browser(browser: BrowserName | null) { this.#keep({ browser }); }
  /** The person wants an icon on the desktop. Whether one is there is asked at the computer; this is only for a repair, which puts it back. */ get desktop(): boolean { return this.#kept.desktop; }
  set desktop(desktop: boolean) { this.#keep({ desktop }); }
  get servers(): readonly KnownServer[] { return this.#kept.servers; }
  /** The newest first. One that is here already moves up, whichever of its addresses answered this time. */
  add(server: KnownServer): void { this.#keep({ servers: [server, ...this.servers.filter((one) => !isSame(one, server))].slice(0, MOST_SERVERS) }); }
  /** What the computer still trusts stays written down. */
  forget(): void { if (this.servers.every(({ authority }) => authority === null)) rmSync(this.folder, { recursive: true, force: true }); }
  remove(origin: string): void { this.#keep({ servers: this.servers.filter((one) => one.origin !== origin) }); }
}
const isSame = (a: KnownServer, b: KnownServer): boolean => a.origin === b.origin || (a.authority !== null && a.authority === b.authority);

function isServer(value: unknown): value is KnownServer {
  if (typeof value !== 'object' || value === null) return false;
  const { origin, others, authority } = value as Partial<Record<keyof KnownServer, unknown>>;
  const isOrigin = (one: unknown): boolean => typeof one === 'string' && URL.parse(one)?.protocol === 'https:' && new URL(one).origin === one;
  return isOrigin(origin) && Array.isArray(others) && others.every(isOrigin) && (authority === null || typeof authority === 'string');
}
