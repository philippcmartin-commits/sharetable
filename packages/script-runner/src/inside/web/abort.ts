import { NamedError, errorForScript, toScript } from '../world/boundary.ts';
import { setTimeout } from '../timers.ts';
import { world } from '../world/world.ts';

type Listener = (event: unknown) => void;
/** What `fetch` needs of a signal. The script can put functions of its own over those of the object, so they are not used. */
interface Watched { aborted: boolean; reason(): unknown; /** Ours, called before those of the script. Returns how to end it. */ listen(run: () => void): () => void }
/** Only our own code may make a signal or end it. */
const KEY = Symbol('ours');

let endSignal: (signal: AbortSignal, reason: unknown) => void;
/** null: it was not made here, whatever it looks like. */
export let watched: (given: unknown) => Watched | null;
const makeSignal = (): AbortSignal => new AbortSignal(KEY);

export class AbortSignal {
  #reason: unknown = undefined;
  #aborted = false;
  #heard: Listener[] = [];
  readonly #ours = new Set<() => void>();
  /** As in browsers: one listener by assignment, besides those that are added. */
  onabort: Listener | null = null;
  constructor(key?: unknown) { if (key !== KEY) throw new TypeError('An AbortSignal comes from an AbortController'); }

  static {
    endSignal = (signal, reason) => {
      if (signal.#aborted) return;
      signal.#aborted = true;
      signal.#reason = reason ?? errorForScript(new NamedError('AbortError', 'This was stopped by the script'));
      const event = toScript({ type: 'abort', target: signal });
      const heard = signal.#heard;
      signal.#heard = [];
      for (const run of signal.#ours) run();
      if (typeof signal.onabort === 'function') world.call(signal.onabort, signal, event);
      for (const run of heard) world.call(run, signal, event);
    };
    watched = (given) => {
      if (typeof given !== 'object' || given === null || !(#ours in given)) return null;
      const signal = given as AbortSignal;
      return { aborted: signal.#aborted, reason: () => signal.#reason, listen(run) { signal.#ours.add(run); return () => { signal.#ours.delete(run); }; } };
    };
  }
  static abort(reason?: unknown): AbortSignal {
    const signal = makeSignal();
    endSignal(signal, reason);
    return signal;
  }
  static timeout(ms: unknown): AbortSignal {
    const signal = makeSignal();
    setTimeout(() => { endSignal(signal, errorForScript(new NamedError('TimeoutError', 'The time for this is over'))); }, ms);
    return signal;
  }

  get aborted(): boolean { return this.#aborted; }
  get reason(): unknown { return this.#reason; }
  throwIfAborted(): void { if (this.#aborted) throw this.#reason; }
  addEventListener(type: unknown, run: unknown): void {
    if (type === 'abort' && typeof run === 'function' && !this.#heard.includes(run as Listener)) this.#heard.push(run as Listener);
  }
  removeEventListener(type: unknown, run: unknown): void { if (type === 'abort') this.#heard = this.#heard.filter((heard) => heard !== run); }
}

export class AbortController {
  readonly #signal = makeSignal();
  get signal(): AbortSignal { return this.#signal; }
  abort(reason?: unknown): void { endSignal(this.#signal, reason); }
}
