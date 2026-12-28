import type { FromRunner } from '@sharetable/shared';
import type { Hiding } from './secrets.ts';

type Level = Extract<FromRunner, { type: 'log' }>['level'];
const SAVE_EVERY_MS = 500;
const MARK: Record<Level, string> = { log: '', info: '', warn: '[warning] ', error: '[error] ' };

interface ConsoleOptions { hide: Hiding; /** Characters. What comes after is thrown away. */ most: number; /** With everything so far. */ save(text: string): void }
/** What a script writes. Saved while it runs, so whoever tests it can follow. */
export class ScriptConsole {
  readonly #options: ConsoleOptions;
  #text = '';
  #isFull = false;
  #timer: NodeJS.Timeout | null = null;
  constructor(options: ConsoleOptions) { this.#options = options; }

  get text(): string { return this.#text; }
  add(level: Level, text: string): void {
    if (this.#isFull) return;
    const { hide, most } = this.#options;
    // Secrets first, then the length: a cut through the middle of a secret would leave half of it.
    const line = `${this.#text === '' ? '' : '\n'}${MARK[level]}${hide.text(text)}`;
    this.#isFull = this.#text.length + line.length > most;
    this.#text = this.#isFull ? `${(this.#text + line).slice(0, most)}\n[The rest is left out: the console keeps ${most.toLocaleString('en-US')} characters.]` : this.#text + line;
    this.#timer ??= setTimeout(() => { this.flush(); }, SAVE_EVERY_MS);
  }
  /** Saves what isn't saved yet, now. */
  flush(): void {
    if (!this.#timer) return;
    clearTimeout(this.#timer);
    this.#timer = null;
    this.#options.save(this.#text);
  }
}
