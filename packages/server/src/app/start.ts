import type { IncomingMessage } from 'node:http';
import { prepareSetup } from '../accounts/index.ts';
import { currentSettings } from '../accounts/index.ts';
import type { PasswordHasher } from '../accounts/index.ts';
import { framePage } from '@sharetable/extension-kit';
import { recoverExportsAtStart } from '../handlers/exports.ts';
import { readAppFiles } from '../http/appFiles.ts';
import { buildServer } from '../http/server.ts';
import { forgetUnfinished } from '../backup/service.ts';
import { Awake } from './awake.ts';
import type { AwakeCommand } from './awake.ts';
import { aiDoor } from '../mcp/door.ts';
import { openDataFolder } from './dataFolder.ts';
import type { KeyOptions } from './key/keyFile.ts';
import type { SmtpOptions } from '../mail/smtp.ts';
import type { NetworkAnswer } from '@sharetable/shared';
import { NetworkDoor } from '../network/door.ts';
import { hostsNow } from '../network/hosts.ts';
import type { Hosts } from '../network/hosts.ts';
import { copiesNow } from '../data/backups/copies.ts';
import { tellCopies } from './copies.ts';
import type { CopiesMessage, DoorMessage } from './parent.ts';
import { clockRounds, hourly, untilNextTick } from './jobs.ts';
import { openLog } from './logFile.ts';
import { repeat } from './repeat.ts';
import { secondServer } from './secondServer.ts';
import { stackOf, wire } from './wire.ts';
import type { Parts, WireOptions } from './wire.ts';

const MINUTE = 60_000;
/** How often waiting mails are looked at. */
const MAIL_ROUND_MS = 30_000;
/** Only this computer. Others come through `NetworkDoor`. */
const HOST = '127.0.0.1';
/** A laptop that wakes up in another network has another address. */
const NETWORK_ROUND_MS = MINUTE;
/** Somebody who has just made a copy looks for it soon. */
const COPIES_ROUND_MS = 20_000;
/** When it asks is up to `Updates`: once a day at most, if somebody has switched that on. */
const UPDATE_ROUND_MS = 5 * MINUTE;
/** So that the answer to a change still gets out through the door that is closed. */
const BEFORE_CHANGE_MS = 300;
/** Requests that take longer than this when the server stops are cut off. */
const LAST_REQUESTS_MS = 10_000;

export interface StartOptions {
  /** The data folder. */ data: string; /** 0: any free one. */ port: number; /** The built app. */ appFolder?: string;
  clock?: () => number; passwords?: PasswordHasher; /** For tests with a mail server of their own. */ smtp?: SmtpOptions; serverZone?: string;
  /** See `wire.ts`. */ freeBytes?: WireOptions['freeBytes'];
  /** See `wire.ts`. */ reading?: WireOptions['reading'];
  /** How scripts run, see `wire.ts`. */ scripts?: WireOptions['scripts'];
  /** Where the key is and how it is protected. */ key?: KeyOptions;
  /** Tests don't start one. */ awake?: AwakeCommand;
  /** See `wire.ts`. */ airtable?: WireOptions['airtable'];
  /** See `wire.ts`. */ updates?: WireOptions['updates']; /** See `wire.ts`. */ sso?: WireOptions['sso'];
  /** Told how others get in: at first, and whenever that changes. */ onDoor?: (door: DoorMessage['door']) => void;
  /** Told whenever the app starts in a browser on this computer. */ onArrival?: () => void;
  /** Told the last backups and snapshots: before it runs, and whenever something about them changes. */ onCopies?: (copies: CopiesMessage['copies']) => void;
  /** Tests must never listen on the network. */ network?: { everywhere: string; hosts: () => Hosts };
}
export interface Running {
  url: string; parts: Parts; /** false: the app isn't built, only the API answers. */ hasApp: boolean;
  /** As long as there is no admin: the code to create one. Only show it on this machine. */ setupCode: string | null;
  stop(): Promise<void>;
  /** For an error nobody caught: writes it down with everything that still waits for the disk. The process has to end after this. */ crashed(error: unknown): void;
}

/** Says it only when something is different: the network is looked at every minute. */
function tellDoor(tell: (door: DoorMessage['door']) => void): (answer: NetworkAnswer) => void {
  let last = 'null';
  return ({ network, joinLink }) => {
    const internet = network.kind === 'proxy' && network.internet && joinLink !== null ? { internet: { address: network.address, port: network.port } } : {};
    const door = network.kind === 'off' ? null : { port: network.kind === 'certificate' ? network.port : null, link: joinLink, ...internet };
    if (JSON.stringify(door) === last) return;
    last = JSON.stringify(door);
    tell(door);
  };
}
/**
 * As soon as the app runs in a browser, it asks who is signed in; in one that blocks cookies it doesn't come that far. Another website can send the same request,
 * but not without saying so. A page that is open already asks the same when the server is back, so it only counts after a page was loaded.
 */
function arrivals(onArrival: () => void): (request: IncomingMessage) => void {
  let isLoaded = false;
  return ({ method, url = '', headers }) => {
    if (method !== 'GET') return;
    // A browser that doesn't say what it wants to have a page for says at least that it wants one.
    if (!url.startsWith('/api/') && (headers['sec-fetch-dest'] ?? (headers.accept?.includes('text/html') ? 'document' : '')) === 'document') isLoaded = true;
    if (!isLoaded || url !== '/api/v1/session' || !['same-origin', undefined].includes(headers['sec-fetch-site'] as string | undefined)) return;
    isLoaded = false;
    onArrival();
  };
}
export async function start({
  data, port, appFolder, clock = Date.now, passwords, smtp, serverZone, key, scripts, network, onDoor = () => {}, onArrival, onCopies, awake: awakeCommand, freeBytes, reading, airtable, updates, sso,
}: StartOptions): Promise<Running> {
  const folder = openDataFolder(data, key);
  const log = openLog(folder.logs);
  const failed = (job: string, error: unknown): void => { log.write({ at: new Date(clock()).toISOString(), job, error: stackOf(error) }); };
  let parts: Parts | undefined;
  let door: NetworkDoor | undefined;
  let change: NodeJS.Timeout | undefined;
  const mover = folder.moveLog((error) => { failed('log', error); });
  const awake = new Awake(() => parts !== undefined && currentSettings(parts.accounts).keepAwake, awakeCommand);
  try {
    forgetUnfinished(folder.path);
    let url = port === 0 ? '' : `http://localhost:${port}`;
    const hosts = network?.hosts ?? hostsNow;
    const doorForHandlers: NonNullable<WireOptions['network']> = {
      answer: () => { if (!door) throw new Error('The server is still starting'); return door.answer; }, names: () => hosts().names,
      changed: () => { clearTimeout(change); change = setTimeout(() => { void door?.refresh(); }, BEFORE_CHANGE_MS); },
    };
    const made = parts = wire({
      folder, clock, log: log.write, address: () => door?.address ?? url, network: doorForHandlers, awake, ...(passwords ? { passwords } : {}),
      ...(smtp ? { smtp } : {}), ...(serverZone ? { serverZone } : {}), ...(scripts ? { scripts } : {}), ...(freeBytes ? { freeBytes } : {}), ...(reading ? { reading } : {}),
      ...(airtable ? { airtable } : {}), ...(updates ? { updates } : {}), ...(sso ? { sso } : {}),
    });
    await recoverExportsAtStart(made.store, made.exportFiles, made.ports.audit);
    await made.moving.recover();
    await made.workPlace.empty();
    const setupCode = prepareSetup(made.accounts);
    await made.automations.start();
    made.syncs.start();
    const files = appFolder === undefined ? null : readAppFiles(appFolder);
    const allowedHosts: string[] = [];
    const app = await buildServer({ ports: made.ports, handlers: made.handlers, https: false, allowedHosts, uploadLimit: made.uploadLimit, live: made.live, app: files, frame: framePage(), ai: aiDoor(made.ai) });
    if (onArrival) app.server.on('request', arrivals(onArrival));
    await app.listen({ host: HOST, port });
    const used = (app.server.address() as { port: number }).port;
    url = `http://localhost:${used}`;
    allowedHosts.push(`localhost:${used}`, `${HOST}:${used}`);
    const own = door = new NetworkDoor({ store: made.store, accounts: made.accounts, hosts, open: secondServer(made, files, network?.everywhere), onSettled: tellDoor(onDoor), onError: (error) => { failed('network', error); } });
    // Not waited for: this computer can use the server even if the door doesn't open.
    void own.refresh();
    awake.refresh();

    const lookAtCopies = onCopies && tellCopies(() => copiesNow(made.store.db), onCopies);
    lookAtCopies?.();
    const rounds = [
      repeat(() => untilNextTick(clock()), clockRounds(made, failed), (error) => { failed('clock', error); }, 0),
      repeat(() => 60 * MINUTE, () => hourly(made, failed), (error) => { failed('hourly', error); }, MINUTE),
      // On its own, so a mail server that hangs holds up nothing but mails.
      repeat(() => MAIL_ROUND_MS, () => made.post.round(), (error) => { failed('mail', error); }),
      repeat(() => MINUTE, async () => { awake.refresh(); }, (error) => { failed('awake', error); }),
      repeat(() => NETWORK_ROUND_MS, () => own.refresh(), (error) => { failed('network', error); }),
      repeat(() => MINUTE, () => made.backups.round(), (error) => { failed('backup', error); }),
      ...(lookAtCopies ? [repeat(() => COPIES_ROUND_MS, async () => { lookAtCopies(); }, (error) => { failed('copies', error); })] : []),
      repeat(() => UPDATE_ROUND_MS, () => made.updates.round(), (error) => { failed('updates', error); }),
    ];
    return {
      url, parts: made, setupCode, hasApp: files !== null,
      crashed(error) { failed('crash', error); log.close(); },
      async stop() {
        // A connection that is still sending an answer when closing begins would stay open afterwards, although nothing more comes.
        const sweep = setInterval(() => { app.server.closeIdleConnections(); }, 50);
        const timer = setTimeout(() => { app.server.closeAllConnections(); }, LAST_REQUESTS_MS);
        // A mail that is on its way stays in line for the next start.
        made.asked.close();
        const mails = made.post.close();
        awake.close();
        // Exports and moves end by themselves with "stopped" and need the database for that.
        clearTimeout(change);
        await Promise.all([mails, made.backups.stop(), made.exports.close(), made.moving.close(), made.overview.close(), made.updates.close(), app.close(), own.close(), ...rounds.map((round) => round.stop())]);
        // After the last request, so that a click still becomes a run. What runs goes on after the next start.
        await Promise.all([made.automations.stop(), made.syncs.stop()]);
        clearInterval(sweep);
        clearTimeout(timer);
        await mover.stop();
        log.close();
        folder.close();
      },
    };
  } catch (error) {
    failed('start', error);
    // It looks into the database every now and then.
    awake.close();
    await door?.close();
    await parts?.live.close();
    await parts?.overview.close();
    await parts?.automations.stop();
    await parts?.syncs.stop();
    await mover.stop();
    log.close();
    folder.close();
    throw (error as { code?: string }).code === 'EADDRINUSE' ? new Error(`Port ${port} is used by another program. Choose another one with --port.`) : error;
  }
}
