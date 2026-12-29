import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { constants, setPriority } from 'node:os';
import { SCRIPT_CUT, SCRIPT_MOST, readMessage } from '@sharetable/shared';
import type { ToRunner } from '@sharetable/shared';
import { linesOf } from './lines.ts';

/** How to start a runner. */
export interface RunnerCommand { program: string; args: readonly string[]; /** Everything it gets of the environment. */ env: Readonly<Record<string, string>> }
/** `code` null: a signal ended it, or it never started. */
interface Ended { code: number | null; signal: NodeJS.Signals | null }
const MOST_WORDS = 4000;

/** With the sign that tells whoever hides secrets that there was more. */
const cutAt = (text: string): string => (text.length > MOST_WORDS ? `${text.slice(0, MOST_WORDS)}${SCRIPT_CUT}` : text);

/** One child process that runs one script. Nothing it does can throw here. */
export class RunnerProcess {
  readonly #child: ChildProcessWithoutNullStreams;
  /** What it writes, one line for each message, from after "ready" on. Ends or throws when the process is gone. */ readonly lines: AsyncGenerator<string, void>;
  /** false: it ended, or said something else first. */ readonly ready: Promise<boolean>;
  /** After its end, when everything it wrote has been read or thrown away. */ readonly closed: Promise<Ended>;
  #isOpen = true;
  #words = '';
  #drained: Promise<void> | null = null;

  constructor({ program, args, env }: RunnerCommand, priority: number = constants.priority.PRIORITY_BELOW_NORMAL) {
    this.#child = spawn(program, args, { env: { ...env }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const { stdin, stdout, stderr, pid } = this.#child;
    this.closed = new Promise((resolve) => {
      this.#child.on('error', (error) => { this.#words += error.message; });
      this.#child.once('close', (code, signal) => { this.#isOpen = false; resolve({ code, signal }); });
    });
    this.#child.once('exit', () => { this.#isOpen = false; });
    // The other end can go away at any moment. `closed` tells about it.
    for (const stream of [stdin, stdout, stderr]) stream.on('error', () => undefined);
    stderr.on('data', (data: Buffer) => { if (this.#words.length <= MOST_WORDS) this.#words = cutAt(this.#words + data.toString()); });
    this.lines = linesOf(stdout, SCRIPT_MOST.messageBytes);
    this.ready = this.lines.next().then(({ value }) => {
      if (typeof value !== 'string' || readMessage(value)?.type !== 'ready') return false;
      // People at the screen come first. Only now, because on a busy computer a start with low priority takes longer than anyone waits. Not every system
      // lets us do this, and it works without.
      if (pid !== undefined) try { setPriority(pid, priority); } catch { /* It stays as it is. */ }
      return true;
    }, () => false);
  }

  /** false: it has ended, or was told to. */ get isOpen(): boolean { return this.#isOpen; }
  /** What it wrote to its error output first, for the log. */ get words(): string { return this.#words; }

  /** Resolves when the process has room for more. What goes to one that has ended is lost, without an error. */
  async send(message: ToRunner): Promise<void> { await this.sendLine(JSON.stringify(message)); }
  async sendLine(line: string): Promise<void> {
    const { stdin } = this.#child;
    if (!this.#isOpen || stdin.write(`${line}\n`)) return;
    this.#drained ??= new Promise((resolve) => {
      const done = (): void => { stdin.off('drain', done); stdin.off('close', done); this.#drained = null; resolve(); };
      stdin.on('drain', done);
      stdin.on('close', done);
    });
    await this.#drained;
  }
  /** Ends it at once, whatever it is doing. */
  kill(): void {
    this.#isOpen = false;
    this.#child.kill('SIGKILL');
    for (const stream of [this.#child.stdin, this.#child.stdout, this.#child.stderr]) stream.destroy();
  }
}
