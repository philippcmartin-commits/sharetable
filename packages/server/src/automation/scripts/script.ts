import { SCRIPT_EXIT_MEMORY, SCRIPT_MOST, readMessage } from '@sharetable/shared';
import type { RunnerMessage, ScriptError, ScriptStart, ScriptLimits, Step } from '@sharetable/shared';
import { Halt } from '../running/failures.ts';
import type { ScriptResult } from '../running/scripts.ts';
import { carryOutCall } from './calls.ts';
import type { Calling } from './calls.ts';
import { ScriptConsole } from './console.ts';
import { LineTooLong } from './lines.ts';
import { Outputs } from './outputs.ts';
import { Places } from '../../outgoing/places.ts';
import type { RunnerProcess } from './process.ts';
import type { Hiding } from './secrets.ts';
import { WORDS, scriptError } from './words.ts';

interface ScriptOptions {
  runner: RunnerProcess; start: ScriptStart; limits: ScriptLimits; hide: Hiding; declared: Extract<Step, { type: 'runScript' }>['outputs'];
  calling: Omit<Calling, 'signal' | 'send'>; /** Somebody stops the run, or the server stops. */ signal: AbortSignal;
  /** Shows the console while the script runs. */ onConsole(text: string): void;
}
/** Requests of one script on their way at the same time. The others wait, so their answers don't fill the memory. */
const FETCHES_AT_ONCE = 5;
/** Characters of calls that are not carried out yet. */
const MOST_WAITING = 25_000_000;
/** Messages for console and outputs, and their characters. Beyond this a script only keeps the server busy. */
const MOST_CHATTER = { messages: 100_000, characters: 50_000_000 };
/** Node ends with this code when V8 gives up. */
const NODE_ABORT = 134;

/** The script is over, although it was not done. `log`: this should not happen, so the log needs the details. */
class Broken extends Error {
  readonly log: boolean;
  constructor(message: string, log = false) { super(message); this.log = log; }
}

/** One script, from its start to its end, however that comes. Its process is dead afterwards. */
export async function runScript(options: ScriptOptions): Promise<ScriptResult> {
  const { runner, start, limits, hide, declared, signal } = options;
  const talk = new Talk(options);
  let timer: NodeJS.Timeout | undefined;
  let onStop: (() => void) | undefined;
  let error: string | null;
  try {
    const tooLate = new Promise<never>((_, reject) => { timer = setTimeout(() => { reject(new Broken(WORDS.time(limits))); }, limits.seconds * 1000); });
    const stopped = new Promise<never>((_, reject) => { onStop = () => { reject(new Halt()); }; signal.addEventListener('abort', onStop, { once: true }); });
    if (signal.aborted) throw new Halt();
    void runner.send({ type: 'start', start });
    const failure = await Promise.race([talk.listen(), tooLate, stopped]);
    error = failure ? scriptError(failure, (text) => hide.text(text)) : talk.outputs.problem(declared);
  } catch (caught) {
    if (!(caught instanceof Broken)) throw caught;
    if (caught.log) options.calling.onError(new Error(`Script runner: ${caught.message} ${hide.text(runner.words)}`));
    error = caught.message;
  } finally {
    clearTimeout(timer);
    if (onStop) signal.removeEventListener('abort', onStop);
    talk.close();
    runner.kill();
  }
  return { outputs: talk.outputs.all(), console: talk.console.text, error };
}

/** Reads what the runner sends and has it carried out. */
class Talk {
  readonly console: ScriptConsole;
  readonly outputs: Outputs;
  readonly #options: ScriptOptions;
  readonly #calling: Calling;
  readonly #over = new AbortController();
  readonly #open = new Map<number, Promise<void>>();
  /** One after the other, in the order in which the script asked. So it reads what it has written. */ readonly #records = new Places(() => 1);
  readonly #fetches = new Places(() => FETCHES_AT_ONCE);
  #waiting = 0;
  #chatter = { messages: 0, characters: 0 };

  constructor(options: ScriptOptions) {
    const { runner, hide, onConsole } = options;
    this.#options = options;
    this.console = new ScriptConsole({ hide, most: SCRIPT_MOST.console, save: onConsole });
    this.outputs = new Outputs(hide);
    this.#calling = { ...options.calling, signal: this.#over.signal, send: (line) => runner.sendLine(line) };
  }

  /** Until the script says it is done. What it asked for without waiting is still carried out. Returns its error. */
  async listen(): Promise<ScriptError | null> {
    const { runner } = this.#options;
    try {
      for await (const line of runner.lines) {
        const message = readMessage(line);
        if (!message || message.type === 'ready') throw new Broken(WORDS.rubbish, true);
        if (message.type === 'done') { await Promise.all(this.#open.values()); return message.error; }
        this.#take(message, line.length);
      }
    } catch (error) {
      if (error instanceof LineTooLong) throw new Broken(WORDS.tooLong);
      // Otherwise the stream broke off, which means that the process is gone.
      if (error instanceof Broken || runner.isOpen) throw error;
    }
    const { code, signal } = await runner.closed;
    // Where Node gives up with a signal, some systems take another one, so its last words count too.
    if (code === SCRIPT_EXIT_MEMORY || code === NODE_ABORT || signal === 'SIGABRT' || runner.words.includes('JavaScript heap out of memory')) throw new Broken(WORDS.memory(this.#options.limits));
    throw new Broken(WORDS.crashed, true);
  }
  /** Nothing is carried out any more, and nothing is saved later. */
  close(): void {
    this.#over.abort(new Halt());
    this.console.flush();
  }

  #take(message: Exclude<RunnerMessage, { type: 'ready' | 'done' }>, length: number): void {
    if (message.type === 'call') {
      const { call, name, ask } = message;
      if (this.#open.has(call)) throw new Broken(WORDS.rubbish, true);
      if (this.#open.size >= SCRIPT_MOST.waitingCalls) throw new Broken(WORDS.tooManyCalls);
      if (this.#waiting + length > MOST_WAITING) throw new Broken(WORDS.tooMuchWaiting);
      this.#waiting += length;
      this.#open.set(call, this.#answer(call, name, ask).finally(() => { this.#open.delete(call); this.#waiting -= length; }));
      return;
    }
    this.#chatter.messages += 1;
    this.#chatter.characters += length;
    if (this.#chatter.messages > MOST_CHATTER.messages || this.#chatter.characters > MOST_CHATTER.characters) throw new Broken(WORDS.tooTalkative);
    if (message.type === 'log') { this.console.add(message.level, message.text); return; }
    const problem = this.outputs.set(message.key, message.value);
    if (problem !== null) throw new Broken(problem);
  }
  /** Never rejects. */
  async #answer(call: number, name: Extract<RunnerMessage, { type: 'call' }>['name'], ask: unknown): Promise<void> {
    const { signal } = this.#over;
    try {
      const release = await (name === 'fetch' ? this.#fetches : this.#records).take(signal);
      try {
        const answer = await carryOutCall(name, ask, this.#calling, call);
        // Keeps its place until the runner has taken the answer.
        if (!signal.aborted) await this.#options.runner.send(answer);
      } finally { release(); }
    } catch (error) { if (!signal.aborted) this.#calling.onError(error); }
  }
}
