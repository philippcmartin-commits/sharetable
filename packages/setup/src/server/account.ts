import { must } from '../systems/run.ts';
import type { Run } from '../systems/run.ts';

/** Linux names it in many places, so it is a word that nobody else takes. */
export const ACCOUNT = 'toastable';
export const HOME = `/home/${ACCOUNT}`;

/** null: there is no such account. */
async function numberOf(run: Run): Promise<string | null> {
  const { code, said } = await run('id', ['-u', ACCOUNT]);
  return code === 0 && /^[1-9]\d*$/.test(said) ? said : null;
}
export const hasAccount = async (run: Run): Promise<boolean> => await numberOf(run) !== null;

/** Without a password and a shell, so nobody can sign in with it. Its programs run although nobody is signed in. */
export async function makeAccount(run: Run): Promise<void> {
  if (!await hasAccount(run)) await must(run, 'useradd', '--create-home', '--home-dir', HOME, '--shell', '/usr/sbin/nologin', '--user-group', ACCOUNT);
  await must(run, 'loginctl', 'enable-linger', ACCOUNT);
}
/** Runs a program with the rights of this account and nothing of what root has set. */
export async function asAccount(run: Run, program: string, ...args: string[]): Promise<string> {
  const number = await numberOf(run);
  if (number === null) throw new Error(`There is no account "${ACCOUNT}" on this server`);
  const own = [`HOME=${HOME}`, `USER=${ACCOUNT}`, `LOGNAME=${ACCOUNT}`, 'PATH=/usr/local/bin:/usr/bin:/bin', 'LANG=C.UTF-8', `XDG_RUNTIME_DIR=/run/user/${number}`];
  const { code, said } = await run('runuser', ['-u', ACCOUNT, '--', 'env', '-i', `--chdir=${HOME}`, ...own, program, ...args]);
  if (code !== 0) throw new Error(said === '' ? `${program} ended with ${code}` : said);
  return said;
}
