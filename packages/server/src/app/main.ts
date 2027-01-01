import { writeSync } from 'node:fs';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { parseArgs } from 'node:util';
import { COMMANDS } from './commands.ts';
import { openDataFolder } from './dataFolder.ts';
import type { KeyOptions } from './key/keyFile.ts';
import { installerAbove, tellParent, whenParentStops } from './parent.ts';
import { APP_FOLDER, VERSION } from './program.ts';
import { restore } from './restore.ts';
import { terminal } from './screen.ts';
import { start } from './start.ts';
import { stackOf, wire } from './wire.ts';

const HELP = `Toastable

  start                          Start the server
  reset-password <email>         Make a code for a new password, valid for one hour
  remove-second-factor <email>   Turn off the authenticator app of someone who lost it
  restore-account <email>        Let a suspended person in again
  open-for-proxy <address>       Let others in through a program in front that has the certificate, for example https://tables.example.com
    --door-port <number>         Where that program connects, default 4343
    --from <network>             Where it runs, if not on this computer, for example 172.18.0.0/16
    --before <networks>          Other programs before that one, such as Cloudflare, with spaces between them
  close-door                     Let only this computer in
  restore --from <folder>        Bring a backup back, into an empty data folder. Asks which one, and for its password

  --data <folder>                The data folder (or TOASTABLE_DATA)
  --port <number>                Default 4300 (or TOASTABLE_PORT)
  --version                      Which version this is

TOASTABLE_KEY_FILE can name a file outside of the data folder that holds the key for secrets.

Stop the server before you use one of the commands with an email address.`;

async function main(): Promise<void> {
  // On Linux and Mac no other account may read what this program writes: the database, attachments, logs, backups. Windows goes by the rights of the folder.
  process.umask(0o077);
  // Of the addresses of a server Node gives each a quarter of a second. On a busy computer, or far away, that is too short even for one that answers.
  setDefaultAutoSelectFamilyAttemptTimeout(3000);
  const { values, positionals: [command = 'start', what] } = parseArgs({
    allowPositionals: true, options: { data: { type: 'string' }, port: { type: 'string' }, help: { type: 'boolean' }, version: { type: 'boolean' }, 'door-port': { type: 'string' }, from: { type: 'string' }, before: { type: 'string' } },
  });
  if (values.help) { console.log(HELP); return; }
  if (values.version) { console.log(`Toastable ${VERSION}`); return; }
  const data = values.data ?? process.env['TOASTABLE_DATA'];
  if (!data) throw new Error('Say where the data folder is: --data <folder>');
  if (command === 'start') { await serve(data, portFrom(values.port ?? process.env['TOASTABLE_PORT'] ?? '4300')); return; }
  if (command === 'restore') {
    if (!values.from) throw new Error('Say where the backups are: --from <folder>');
    await restore({ from: values.from, data, key: keyOptions(), screen: terminal(), nowMs: Date.now() });
    return;
  }
  const run = COMMANDS[command];
  if (!run) throw new Error(`Not a command: ${command}\n\n${HELP}`);
  const folder = openDataFolder(data, keyOptions());
  try {
    console.log(run(wire({ folder, clock: Date.now, log: () => {} }), { what, doorPort: values['door-port'], from: values.from, before: values.before }));
  } finally { folder.close(); }
}

function keyOptions(): KeyOptions {
  const keyFile = process.env['TOASTABLE_KEY_FILE'];
  return keyFile ? { keyFile } : {};
}
function portFrom(text: string): number {
  const port = Number(text);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error(`${text} is not a port`);
  return port;
}

async function serve(data: string, port: number): Promise<void> {
  tellParent({ type: 'arrived', at: null });
  const running = await start({
    data, port, appFolder: APP_FOLDER, key: keyOptions(), updates: { installer: installerAbove() },
    onCopies: (copies) => { tellParent({ type: 'copies', copies }); },
    onDoor: (door) => { tellParent({ type: 'door', door }); }, onArrival: () => { tellParent({ type: 'arrived', at: new Date().toISOString() }); },
  });
  writeDown = running.crashed;
  const isHeard = tellParent({ type: 'running', url: running.url, setupCode: running.setupCode });
  console.log(`Toastable is running at ${running.url}`);
  if (!running.hasApp) console.log('The app in the browser is not built, only the API answers. Build it with: pnpm build');
  if (running.setupCode && !isHeard) console.log(`Create the first admin at ${running.url}/setup#${running.setupCode}\nor type this code there: ${running.setupCode}`);
  let stopping = false;
  const stop = (): void => {
    if (stopping) return;
    stopping = true;
    running.stop().then(() => process.exit(0), crash);
  };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK'] as const) process.on(signal, stop);
  whenParentStops(stop);
}
let writeDown: (error: unknown) => void = () => {};
/** After an error nobody caught, the memory may no longer show what the database has. Better a restart. */
function crash(error: unknown): void {
  // Written at once: what waits in a stream would be lost with the process.
  try { writeSync(process.stderr.fd, `${stackOf(error)}\n`); } catch { /* Nobody listens there. */ }
  try { writeDown(error); } finally { process.exit(1); }
}
process.on('uncaughtException', crash);
process.on('unhandledRejection', crash);
// Something is wrong with the command, the folder or the port. The message says what.
main().catch((error: unknown) => { writeSync(process.stderr.fd, `${error instanceof Error ? error.message : String(error)}\n`); process.exit(1); });
