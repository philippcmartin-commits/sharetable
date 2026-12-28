import { WrongPassword } from '../backup/keyFile.ts';
import { needEmpty, restoreInto } from '../backup/restoring/restore.ts';
import type { Restored } from '../backup/restoring/restore.ts';
import { RestoreProblem, bytesOf, checkCopy, copiesIn, openCopy } from '../backup/restoring/source.ts';
import type { CopyInFolder, OpenCopy } from '../backup/restoring/source.ts';
import { keyForRestore } from './key/keyFile.ts';
import type { KeyOptions } from './key/keyFile.ts';
import { IS_BUILT } from './program.ts';
import type { Screen } from './screen.ts';

interface RestoreOptions { from: string; data: string; key: KeyOptions; screen: Screen; nowMs: number }
const TRIES = 3;
/** More of them are only counted. */
const NAMED = 20;
const size = (bytes: number): string => (bytes < 1_000_000 ? `${Math.ceil(bytes / 1000)} KB` : bytes < 1_000_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${(bytes / 1_000_000_000).toFixed(1)} GB`);
const time = (at: string): string => at.slice(0, 16).replace('T', ' ');

/** The command for whoever sits at the computer. The password is typed and never an argument, because every program can read those. */
export async function restore({ from, data, key, screen, nowMs }: RestoreOptions): Promise<void> {
  needEmpty(data, null);
  const chosen = await choose(screen, copiesIn(from));
  needEmpty(data, chosen.shelf.root);
  const copy = await openWith(screen, chosen);
  screen.say(`Checking ${size(bytesOf(copy))}. Nothing is written yet.`);
  const damaged = checkCopy(copy, percent(screen, bytesOf(copy)));
  if (damaged.length > 0) {
    const answer = await screen.ask(`${damaged.length} of ${copy.list.files.length} files are missing or damaged in the backup. An older copy has the same ones. Restore everything else? (yes/no)`);
    if (answer.toLowerCase() !== 'yes') throw new RestoreProblem('Nothing was changed.');
  }
  screen.say(`Everything ${damaged.length > 0 ? 'else ' : ''}is as it was written. Restoring.`);
  const done = restoreInto({ copy, without: damaged, data, key: keyForRestore(key), nowMs, onBytes: percent(screen, bytesOf(copy)) });
  for (const line of result(copy, done, data)) screen.say(line);
}

async function choose(screen: Screen, copies: readonly CopyInFolder[]): Promise<CopyInFolder> {
  if (copies.length === 0) throw new RestoreProblem('There are no backups of ShareTable in this folder.');
  const several = new Set(copies.map(({ shelf }) => shelf.installation)).size > 1;
  screen.say('Times are in UTC.');
  for (const [at, copy] of copies.entries()) {
    const more = [...(copy.encrypted ? ['with a password'] : []), ...(several ? [`installation ${copy.shelf.installation}`] : [])];
    screen.say([`${String(at + 1).padStart(4)}  ${time(copy.at)}  database ${size(copy.databaseBytes)}`, ...more].join(', '));
  }
  // Whoever has had the folder in their hands can lay a copy of their own beside the others, newer than all of them, but not one with the password.
  const locked = copies.findIndex(({ encrypted }) => encrypted);
  // Only then is it clear which one is meant. Otherwise the first can be a strange one, and the first with a password an old one.
  const isClear = !several && locked <= 0;
  const answer = await screen.ask(isClear ? 'Which one? Enter its number, or nothing for the first one:' : 'Which one? Enter its number:');
  const chosen = copies[answer === '' && isClear ? 0 : /^\d+$/.test(answer) ? Number(answer) - 1 : -1];
  if (!chosen) throw new RestoreProblem('There is no copy with this number. Nothing was changed.');
  if (!chosen.encrypted && locked >= 0) {
    screen.say('This copy has no password, although others here do. Anybody who had this folder in their hands can have made it, with accounts and passwords of their own.');
    if ((await screen.ask('Restore it only if you know that it is yours. Is it? (yes/no)')).toLowerCase() !== 'yes') throw new RestoreProblem('Nothing was changed.');
  }
  return chosen;
}
async function openWith(screen: Screen, copy: CopyInFolder): Promise<OpenCopy> {
  if (!copy.encrypted) return openCopy(copy, null);
  for (let left = TRIES; ; left -= 1) {
    try { return await openCopy(copy, await screen.askHidden('Password of this backup:')); } catch (error) {
      if (!(error instanceof WrongPassword)) throw error;
      if (left === 1) throw new RestoreProblem('This password is wrong. Nothing was changed.');
      screen.say('This password is wrong. If it was changed, copies from before still have the old one.');
    }
  }
}
function percent(screen: Screen, all: number): (count: number) => void {
  let [done, told] = [0, 0];
  return (count) => {
    done += count;
    const now = Math.min(100, Math.floor((done / Math.max(1, all)) * 10) * 10);
    if (now > told) { told = now; screen.say(`${now} %`); }
  };
}

function result({ list }: OpenCopy, { automations, people, files, lost, snapshotsLeft }: Restored, data: string): string[] {
  const some = (names: readonly string[]): string[] => [...names.slice(0, NAMED).map((name) => `    ${name}`), ...(names.length > NAMED ? [`    and ${names.length - NAMED} more`] : [])];
  const again = lost ? [
    '', 'The key was not in this backup, because it has no password. So this has to be done again:',
    ...(lost.secrets.length > 0 ? ['  Enter these secrets of scripts:', ...some(lost.secrets)] : []), ...(lost.mailPassword ? ['  Enter the password of the mail server.'] : []),
    ...(lost.providers.length > 0 ? ['  Enter the client secret of these providers, so that people can sign in with them:', ...some(lost.providers)] : []),
    ...(lost.secondFactors.length > 0 ? ['  These people sign in with their password only, until they set up their authenticator app again:', ...some(lost.secondFactors)] : []),
    ...(snapshotsLeft > 0 ? [`  ${snapshotsLeft} snapshots of single bases could not come along.`] : []),
  ] : [];
  return [
    '', `Restored the state of ${time(list.at)} UTC into ${data}: ${people} people, ${files} files.`, ...(list.missing > 0 ? [`${list.missing} files were missing already when the copy was made.`] : []), ...again,
    '', 'Everyone has to sign in again. API tokens, links to forms and open invitations of the copy are ended. Only this computer can reach it until somebody opens it to others again.',
    `People, passwords and roles are as they were on ${time(list.at)}. Whoever was suspended, removed or lost a role since then can use it again: look through People before you open it to others.`,
    `Nothing starts by itself yet: ${automations} automations, emails and backups wait until somebody who manages the settings says that this copy is the one to go on with.`,
    'Say so only when the old ShareTable is not running any more. Otherwise both send the same emails.', ...(IS_BUILT ? [] : ['', `Start it with: node packages/server/src/app/main.ts start --data "${data}"`]),
  ];
}
