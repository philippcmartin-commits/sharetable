import { Halt, StepFailure } from '../running/failures.ts';
import { RunnerProcess } from './process.ts';
import type { RunnerCommand } from './process.ts';
import { WORDS } from './words.ts';

export interface RunnersOptions {
  /** `memoryMb`: what the setting says now. */ command(memoryMb: number): RunnerCommand; memoryMb(): number; /** For the log. */ onError(error: unknown): void;
  /** Longest time until a runner is ready. */ startMs?: number; /** A waiting runner that nobody needed for so long is given up. */ idleMs?: number;
  /** While a script runs, as in `node:os`. Below that of the server if left out. */ priority?: number | undefined;
}

/** Runners for scripts. One waits ready after the first script, because starting takes a third of a second. None is used twice. */
export class Runners {
  readonly #options: Required<Omit<RunnersOptions, 'priority'>> & Pick<RunnersOptions, 'priority'>;
  readonly #all = new Set<RunnerProcess>();
  #spare: RunnerProcess | null = null;
  #idle: NodeJS.Timeout | undefined;
  #isStopped = false;
  constructor(options: RunnersOptions) { this.#options = { startMs: 20_000, idleMs: 5 * 60_000, ...options }; }

  /** One that is ready, for one script. Throws `Halt` when the signal comes first. */
  async take(signal: AbortSignal): Promise<RunnerProcess> {
    const spare = this.#spare;
    this.#spare = null;
    clearTimeout(this.#idle);
    // The one that waited can have ended by itself in the meantime.
    if (spare?.isOpen && await this.#isReady(spare, signal)) return spare;
    const fresh = this.#start();
    if (await this.#isReady(fresh, signal)) return fresh;
    throw new StepFailure(WORDS.notStarted);
  }
  /** Starts the one for the next script. */
  prepare(): void {
    if (this.#isStopped || this.#spare?.isOpen) return;
    const spare = this.#spare = this.#start();
    clearTimeout(this.#idle);
    this.#idle = setTimeout(() => { if (this.#spare === spare) this.#spare = null; spare.kill(); }, this.#options.idleMs);
    this.#idle.unref();
  }
  /** Ends all of them, and resolves when they are gone. */
  async stop(): Promise<void> {
    this.#isStopped = true;
    clearTimeout(this.#idle);
    const all = [...this.#all];
    for (const runner of all) runner.kill();
    await Promise.all(all.map(({ closed }) => closed));
  }

  #start(): RunnerProcess {
    if (this.#isStopped) throw new Halt();
    const runner = new RunnerProcess(this.#options.command(this.#options.memoryMb()), this.#options.priority);
    this.#all.add(runner);
    void runner.closed.then(() => { this.#all.delete(runner); });
    return runner;
  }
  async #isReady(runner: RunnerProcess, signal: AbortSignal): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    let onStop = (): void => undefined;
    try {
      const other = new Promise<'late' | 'stopped'>((resolve) => {
        timer = setTimeout(() => { resolve('late'); }, this.#options.startMs);
        onStop = () => { resolve('stopped'); };
        if (signal.aborted) onStop(); else signal.addEventListener('abort', onStop, { once: true });
      });
      const outcome = await Promise.race([runner.ready, other]);
      if (outcome === true) return true;
      runner.kill();
      if (outcome === 'stopped' || this.#isStopped) throw new Halt();
      this.#options.onError(new Error(`Script runner: ${outcome === 'late' ? 'was not ready in time' : 'ended before it was ready'}. ${runner.words}`));
      return false;
    } finally { clearTimeout(timer); signal.removeEventListener('abort', onStop); }
  }
}
