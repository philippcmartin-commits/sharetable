import { spawn } from 'node:child_process';
import { homedir } from 'node:os';

interface Ended { code: number; said: string }
/**
 * Runs a program and waits for it, however long somebody thinks about its question. Never through a shell. It isn't told to hide: that would hide the question of
 * Windows as well. A console doesn't show up all the same, because this program has one that nobody sees.
 */
export type Run = (program: string, args: readonly string[]) => Promise<Ended>;

/** The list of a Mac that says which program opens what can be long. */
const SAID_LENGTH = 1_000_000;
/** The end of it, for an error. */
const SHOWN_LENGTH = 4000;

export const runProgram: Run = (program, args) => new Promise((resolve) => {
  // Not from the folder this runs in: that one may have to be deleted.
  const child = spawn(program, args, { cwd: homedir(), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: false });
  let said = '';
  const hear = (part: Buffer): void => { said = (said + String(part)).slice(-SAID_LENGTH); };
  child.stdout.on('data', hear);
  child.stderr.on('data', hear);
  child.on('error', (error) => { resolve({ code: -1, said: error.message }); });
  child.on('close', (code) => { resolve({ code: code ?? -1, said: said.trim() }); });
});
export async function must(run: Run, program: string, ...args: string[]): Promise<void> {
  const { code, said } = await run(program, args);
  if (code !== 0) throw new Error(`${program} ended with ${code}: ${said.slice(-SHOWN_LENGTH)}`);
}
