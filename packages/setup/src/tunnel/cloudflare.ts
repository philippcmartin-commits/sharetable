import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, isAbsolute, join } from 'node:path';
import type { Place } from '../place.ts';
import type { Run } from '../systems/run.ts';

/** Cloudflare's own program for tunnels. The person installs it; ShareTable never downloads or changes it. */
export interface Cloudflare {
  /** Where it lies. null: it isn't on this computer. */ find: () => string | null;
  run: Run;
  /** What its sign-in leaves behind. With this file one can change the names of the whole domain. */ certificate: string;
}
export const cloudflare = (run: Run): Cloudflare => ({ find: () => findProgram(), run, certificate: join(homedir(), '.cloudflared', 'cert.pem') });

function findProgram(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string | null {
  const isWindows = platform === 'win32';
  // The list of a program that is already running doesn't know what was installed a minute ago.
  const usual = isWindows
    ? [...['ProgramFiles', 'ProgramFiles(x86)'].flatMap((name) => (env[name] ? [join(env[name], 'cloudflared')] : [])), ...(env['LOCALAPPDATA'] ? [join(env['LOCALAPPDATA'], 'Microsoft', 'WinGet', 'Links')] : [])] // no text
    : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];
  const folders = [...usual, ...(env['PATH'] ?? env['Path'] ?? '').split(delimiter)].filter((one) => isAbsolute(one)); // no text
  return folders.map((one) => join(one, isWindows ? 'cloudflared.exe' : 'cloudflared')).find((one) => existsSync(one)) ?? null;
}

/** `notSignedIn`: nobody did it, or not in time. `taken`: the name leads somewhere already. `otherDomain`: another domain was chosen at Cloudflare. */
export type WhyNoTunnel = 'missing' | 'notSignedIn' | 'taken' | 'otherDomain' | 'other';
export class NoTunnel extends Error {
  readonly why: WhyNoTunnel;
  constructor(why: WhyNoTunnel, said = '') { super(said); this.why = why; }
}
const SHOWN = 1500;
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

interface Tunnel { program: string; id: string; name: string }
interface Steps<T> { say(step: 'signIn' | 'making'): void; /** Opens ShareTable for it. If this fails, the tunnel is deleted again. */ use(made: Tunnel): Promise<T>;
  /** It was, but the entry for the name is left at Cloudflare. */ onUndone(): void }

/** A sign-in of the person from before is put aside, because it may be for another domain, or over. An empty file: there was none. */
const asideOf = (certificate: string): string => `${certificate}.before-sharetable`;
function putAside(certificate: string): void {
  putBack(certificate);
  mkdirSync(dirname(certificate), { recursive: true });
  if (existsSync(certificate)) renameSync(certificate, asideOf(certificate)); else writeFileSync(asideOf(certificate), '', { mode: 0o600 });
}
/** Ours can change the names of the whole domain, so it never stays, also not one of a try that was cut off. */
function putBack(certificate: string): void {
  const aside = asideOf(certificate);
  if (!existsSync(aside)) return;
  rmSync(certificate, { force: true });
  if (statSync(aside).size > 0) renameSync(aside, certificate); else rmSync(aside);
}

/** Makes a tunnel at Cloudflare, lets the name lead to it, and opens ShareTable for it. All or nothing, except for the name: Cloudflare's program can't take that back. `signIn`: the person has to do something now. */
export async function makeTunnel<T>({ find, run, certificate }: Cloudflare, place: Place, host: string, steps: Steps<T>): Promise<T> {
  const program = find();
  if (program === null) throw new NoTunnel('missing');
  putAside(certificate);
  try {
    steps.say('signIn');
    const { said } = await run(program, ['tunnel', 'login']);
    if (!existsSync(certificate)) throw new NoTunnel('notSignedIn', said.slice(-SHOWN));
    return await makeWith({ program, run, certificate }, place, host, steps);
  } finally { putBack(certificate); }
}
async function makeWith<T>({ program, run, certificate }: { program: string; run: Run; certificate: string }, place: Place, host: string, { say, use, onUndone }: Steps<T>): Promise<T> {
  say('making');
  const ask = (...words: string[]): ReturnType<Run> => run(program, ['tunnel', '--origincert', certificate, ...words]);
  const name = `sharetable-${randomBytes(4).toString('hex')}`;
  const key = place.tunnelKey;
  let id = '';
  let isNamed = false;
  try {
    rmSync(key, { force: true });
    const made = await ask('create', '--credentials-file', key, name);
    if (made.code !== 0 || !existsSync(key)) throw new NoTunnel('other', made.said.slice(-SHOWN));
    id = idIn(key);
    const led = await ask('route', 'dns', id, host);
    if (led.code !== 0) throw new NoTunnel(/already exists/i.test(led.said) ? 'taken' : 'other', led.said.slice(-SHOWN));
    // If the sign-in was for another domain, Cloudflare puts that one behind the name and calls it done.
    if (led.said.split(/\s+/).some((word) => word.toLowerCase().startsWith(`${host}.`))) throw new NoTunnel('otherDomain', led.said.slice(-SHOWN));
    isNamed = true;
    return await use({ program, id, name });
  } catch (error) {
    // Without this, each try would leave one behind.
    if (id !== '') await ask('delete', '-f', id);
    rmSync(key, { force: true });
    if (isNamed) onUndone();
    throw error;
  }
}
function idIn(key: string): string {
  const { TunnelID: id } = JSON.parse(readFileSync(key, 'utf8')) as { TunnelID?: unknown };
  if (typeof id !== 'string' || !ID.test(id)) throw new NoTunnel('other', 'The tunnel has no name that can be used'); // no text
  return id;
}

/** What the program is told each time it starts. Only this one name leads in, and only to the door of ShareTable. */
export const tunnelSettings = ({ id, host, port, key }: { id: string; host: string; port: number; key: string }): string => [
  `tunnel: ${id}`, `credentials-file: ${JSON.stringify(key)}`, 'ingress:', `  - hostname: ${host}`, `    service: http://127.0.0.1:${port}`, '  - service: http_status:404', '',
].join('\n');
