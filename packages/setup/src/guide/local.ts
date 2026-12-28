import { connect } from 'node:net';
import { t } from '../../../shared/src/language/speech.ts';
import { alone, isFree, startAndWait } from '../install.ts';
import { messageOf } from '../refusal.ts';
import type { BrowserName } from '../window/installed.ts';
import type { News } from '../window/server.ts';
import type { Context } from './context.ts';

/** What the page "Network" of ShareTable suggests for other devices. If it is taken, the next one is suggested there. */
const DOOR_PORT = 4343;
const MORE_PORTS = 20;
const ANSWER_MS = 4000;
const LOOK_MS = 500;

async function ensureRunning({ place, system }: Context): Promise<void> {
  if (place.isRunning && place.state?.phase === 'running') return;
  await alone(place, () => startAndWait({ place, system }));
}
/** Asked at the server itself: the code for the first admin stays in our file until it is started again. null: it doesn't answer. */
async function needsAdmin(url: string): Promise<boolean | null> {
  try {
    const answer = await fetch(new URL('/api/v1/setup', url), { signal: AbortSignal.timeout(ANSWER_MS), redirect: 'error' });
    return ((await answer.json()) as { needed?: unknown }).needed === true;
  } catch { return null; }
}
export const isUnfinished = async ({ place }: Context): Promise<boolean> => { const { url, setupCode } = place.state ?? {}; return url !== undefined && setupCode !== undefined && (await needsAdmin(url)) === true; };

/** Where the person goes on in ShareTable: the account of the first admin, or the first steps after it. The code stands behind "#". */
async function addressToGoOn(context: Context, isNew = false): Promise<string> {
  const { place, use } = context;
  const { url = '', setupCode } = place.state ?? {};
  // Whoever wants an address on the internet has no use for the steps about the own network.
  const why = use === null ? '' : `?for=${use === 'public' ? 'me' : use}`;
  if (await isUnfinished(context)) return `${url}/setup${why}#${setupCode ?? ''}`;
  return isNew ? `${url}/first-steps${why}` : url;
}

/** `path`: a page there, once there is an admin. */
export const openHere = (context: Context, isNew = false, path = '', browser?: BrowserName): Promise<News> => context.opening.open({
  isHere: true, address: async () => { await ensureRunning(context); return path === '' ? addressToGoOn(context, isNew) : `${context.place.state?.url ?? ''}${path}`; },
}, browser);

/** Nobody but the person knows whether that is still needed, so nothing here changes it. */
export const foreignText = (): string => t('ShareTable doesn’t start by itself when you sign in: under its name, this computer starts something else. That stays as it is.');
export const startsByItself = ({ place, system }: Context): boolean => system.startsItself(place.settings.name, place.command) === 'on';
export const isForeign = ({ place, system }: Context): boolean => system.startsItself(place.settings.name, place.command) === 'foreign';
/** The entry in the menu, and the icon on the desktop if somebody wants one. Only the first one is worth an error: it is the way to everything else. */
export async function showItself({ computer, place, known, troubles }: Pick<Context, 'computer' | 'place' | 'known' | 'troubles'>): Promise<void> {
  if (computer.desktop === 'icon' && known.desktop) try { await computer.addToDesktop(place); } catch { troubles.add('desktop'); }
  await computer.addToMenu(place);
}
/** Without an entry in the menu everything else still works. */
export async function toMenu({ computer, place, troubles }: Context): Promise<string | null> {
  try { await computer.addToMenu(place); return null; } catch (error) { troubles.add('menu'); return messageOf(error); }
}

/** A program that listens for the whole network can leave the port of this computer free all the same. So it is also asked whether somebody answers. */
const answers = (port: number): Promise<boolean> => new Promise((done) => {
  const socket = connect({ port, host: '127.0.0.1', timeout: LOOK_MS });
  const end = (isSo: boolean) => (): void => { socket.destroy(); done(isSo); };
  socket.on('connect', end(true)).on('error', end(false)).on('timeout', end(false));
});
/** Where others come in: as the server says it, or as it will be suggested there if nobody has opened it yet. */
export async function portForOthers({ place, doorPort = DOOR_PORT }: Context): Promise<number> {
  const port = place.isRunning ? place.state?.door?.port : undefined;
  if (typeof port === 'number') return port;
  for (let next = doorPort; next < doorPort + MORE_PORTS; next += 1) if (await isFree(next) && !(await answers(next))) return next;
  return doorPort;
}
