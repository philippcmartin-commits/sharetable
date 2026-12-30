import type { Run } from '../systems/run.ts';
import { ACCOUNT, HOME, asAccount, hasAccount, makeAccount } from './account.ts';
import { hasCaddy, installCaddy, serve } from './caddy.ts';

/** What this takes of the computer. Tests have one that is made up. */
export interface Server {
  run: Run; isRoot: boolean; caddyFolder: string;
  isFree(port: number): Promise<boolean>;
  /** Its own addresses. Behind the network of some providers they are not the one that others see. */ addresses(): readonly string[];
  /** Where the names on the internet send people who open it. Empty: nowhere. */ leadsTo(host: string): Promise<string[]>;
  /** The program that was downloaded, in a folder that every account can read and only root can change. */ handOver(): { folder: string; takeAway(): void };
  /** Why people can't open the address on this server. null: they can. */ problemAt(host: string, isOwnCertificate: boolean): Promise<string | null>;
  ask(question: string): Promise<boolean>; say(line: string): void; wait(ms: number): Promise<void>;
}
export interface Wish { host: string; port: number; isOwnCertificate: boolean }

const COMMAND = `${HOME}/.local/lib/toastable/toastable`;
/** The certificate is fetched from outside, and a busy server takes its time. */
const PATIENCE = { times: 60, everyMs: 2000 };
const STARTS = { times: 60, everyMs: 500 };

const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
/** An address as somebody types it, as "tables.example.com". It ends up in commands and files, so nothing else gets through. null: it isn't one. */
export function hostOf(typed: string): string | null {
  const text = typed.trim().toLowerCase();
  const url = URL.parse(text.includes('://') ? text : `https://${text}`);
  const host = (url?.hostname ?? '').replace(/\.$/, '');
  const labels = host.split('.');
  return labels.length >= 2 && host.length <= 253 && labels.every((one) => LABEL.test(one)) && !/^\d+$/.test(labels.at(-1) ?? '') ? host : null;
}

/** Installs Toastable on a rented server, or updates it, with a program in front that has the certificate. true: people can open the address. */
export async function prepareServer(server: Server, { host, port, isOwnCertificate }: Wish): Promise<boolean> {
  const { run, say } = server;
  if (!server.isRoot) throw new Error('This prepares the whole server, so its administrator has to do it. Put "sudo" in front of the command.');
  if ((await run('systemctl', ['--version'])).code !== 0) throw new Error('This server has no systemd, which starts Toastable with the computer. docs/guides/on-a-server.md says how it works by hand.');
  const [isThere, isCaddyThere] = [await hasAccount(run), await hasCaddy(run)];
  if (!isCaddyThere) for (const door of [80, 443]) await needFree(server, door, port);

  say(plan({ host, port, isThere, isCaddyThere }));
  const seen = await server.leadsTo(host);
  if (!isOwnCertificate && !seen.some((one) => server.addresses().includes(one))) say(notHere(host, seen, server.addresses()));
  if (!await server.ask('Go on?')) { say('Nothing was changed.'); return false; }

  say('\nThe account and Toastable ...');
  await makeAccount(run);
  await systemOf(server);
  const { folder, takeAway } = server.handOver();
  try { await putThere(server, folder); } finally { takeAway(); }
  await asAccount(run, COMMAND, 'open-for-proxy', `https://${host}`, '--door-port', String(port));

  say('The program in front ...');
  if (!isCaddyThere && !await installCaddy(run)) {
    throw new Error('Toastable is installed, but this system has no package for Caddy. Install it as https://caddyserver.com/docs/install says, then type the same command again.');
  }
  await serve(run, server.caddyFolder, { host, port, isOwnCertificate });
  await openFirewall(run, say);

  say('Waiting for the certificate ...');
  let problem = await server.problemAt(host, isOwnCertificate);
  for (let time = 1; problem !== null && time < PATIENCE.times; time += 1) { await server.wait(PATIENCE.everyMs); problem = await server.problemAt(host, isOwnCertificate); }
  if (problem !== null) { say(notYet(host, problem)); return false; }
  const code = /\/setup#([\w-]+)/.exec(await asAccount(run, COMMAND, 'status'))?.[1];
  say(done(host, code));
  return true;
}

/** Linux starts the services of an account a moment after it was told to. */
async function systemOf({ run, wait }: Server): Promise<void> {
  for (let time = 1; ; time += 1) {
    try { await asAccount(run, 'systemctl', '--user', 'show-environment'); return; } catch (error) { if (time >= STARTS.times) throw error; }
    await wait(STARTS.everyMs);
  }
}
/** The same command also brings a newer version. */
async function putThere({ run, say }: Server, folder: string): Promise<void> {
  try { await asAccount(run, `${folder}/node`, `${folder}/manage.js`, 'install'); } catch (error) {
    if (!(error instanceof Error && error.message.includes('is installed already'))) throw error;
    say('This version is there already.');
  }
}
async function openFirewall(run: Run, say: (line: string) => void): Promise<void> {
  if (/^Status: active/m.test((await run('ufw', ['status'])).said)) {
    for (const door of ['80/tcp', '443/tcp']) await run('ufw', ['allow', door]);
    say('The firewall lets in 80 and 443.');
  }
  if ((await run('firewall-cmd', ['--state'])).code !== 0) return;
  for (const kind of ['http', 'https']) await run('firewall-cmd', ['--permanent', `--add-service=${kind}`]);
  await run('firewall-cmd', ['--reload']);
  say('The firewall lets in 80 and 443.');
}

const plan = ({ host, port, isThere, isCaddyThere }: { host: string; port: number; isThere: boolean; isCaddyThere: boolean }): string => `
This prepares this server, so that people open Toastable at https://${host}

  1. ${isThere ? `The account "${ACCOUNT}" is there already` : `An account "${ACCOUNT}" without any rights and without a password`}
  2. Toastable in ${HOME}, ${isThere ? 'or the newer version of it. The tables are copied first' : 'started with the server'}
  3. ${isCaddyThere ? 'Caddy is there already. Its other websites stay as they are' : 'Caddy, a free program that gets the certificate, from the packages of this system'}
  4. Lines for this address in the settings of Caddy, which hands everything to Toastable at 127.0.0.1:${port}
  5. If a firewall of this system is on: let in 80 and 443
`;
/** Asked twice, because a program can hold a port for a moment only. */
async function needFree({ isFree, wait, run }: Server, door: number, port: number): Promise<void> {
  if (await isFree(door)) return;
  await wait(3000);
  if (await isFree(door)) return;
  const name = /\(\("([^"]+)"/.exec((await run('ss', ['-Hltnp', `sport = :${door}`])).said)?.[1];
  throw new Error(otherProgram(door, port, name ?? 'maybe nginx or Apache'));
}
const otherProgram = (door: number, port: number, name: string): string => `Another program on this server uses port ${door}, ${name}. Nothing was changed.
Install Toastable for an account of its own with install.sh, and let that program pass the address on to 127.0.0.1:${port}. docs/guides/on-a-server.md has the lines for nginx.`;
const notHere = (host: string, seen: readonly string[], own: readonly string[]): string => `Careful: ${seen.length === 0 ? `${host} leads nowhere yet` : `${host} leads to ${seen.join(', ')}`}, and this server has ${own.join(', ')}.
Until it leads here, there is no certificate and nobody gets in. Add an entry "A" for it where your domain is managed. If your provider
gives the server its address in another way, or another program stands before it, that can be right all the same.
`;
const notYet = (host: string, problem: string): string => `
Toastable is installed and runs, but https://${host} can't be opened yet: ${problem}
  - Does the address lead to this server? A new entry can take an hour.
  - Does the firewall of your provider let in 80 and 443? It is on their website, not here.
  - "journalctl -u caddy -n 50" shows what Caddy says.
Caddy goes on trying by itself. Afterwards type the same command again: it does no harm, and shows the code for the first admin.`;
const done = (host: string, code: string | undefined): string => `
Toastable is there: https://${host}
${code === undefined ? 'It has an admin already.' : `
Make the first account now. Whoever has this address becomes the admin, so give it to nobody:
  https://${host}/setup#${code}

Then, in Toastable: a second factor under "Your account", and backups in the admin area into a folder that is copied somewhere else.`}`;
