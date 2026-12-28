import { spawn } from 'node:child_process';
import type { ChildProcess, ChildProcessByStdio } from 'node:child_process';
import { once } from 'node:events';
import type { Readable } from 'node:stream';
import { setTimeout as pause } from 'node:timers/promises';
import type { DoorMessage } from '../../../server/src/app/parent.ts';
import type { Place, State } from '../place.ts';
import { endLeftOver } from './leftOver.ts';

/** What the server says about its door for the tunnel. undefined: it isn't open, or not for that. */
type OpenDoor = NonNullable<DoorMessage['door']>['internet'];

const FIRST_PAUSE_MS = 2000;
const LONGEST_PAUSE_MS = 60_000;
const STABLE_MS = 5 * 60_000;
const LINE_LENGTH = 2000;
const LONGEST_END_MS = 5000;
/** The door opens a moment after the server runs. */
const SHUT_AFTER_MS = 5000;

/** Keeps the tunnel open beside the server, as long as the files of the program say that there is one. Looked at in every round of `run.ts`. */
export class TunnelKeeper {
  readonly #place: Place;
  readonly #note: (text: string) => void;
  #child: ChildProcess | null = null;
  /** For which tunnel it was started. */ #runs = '';
  /** Cloudflare is reached over several lines. One is enough. */ readonly #lines = new Set<string>();
  /** One that is still on its way out. */ #ending: Promise<unknown> = Promise.resolve();
  #startedAt = 0;
  #nextAt = 0;
  #pause = FIRST_PAUSE_MS;
  /** Since when there is a way, but no door behind it. */ #shutSince = 0;
  constructor(place: Place, note: (text: string) => void) { this.#place = place; this.#note = note; endLeftOver(place); }

  /** null: there is none. */
  get state(): NonNullable<State['tunnel']> | null {
    if (this.#shutSince > 0) return Date.now() - this.#shutSince > SHUT_AFTER_MS ? 'shut' : 'trying';
    return this.#runs === '' ? null : this.#lines.size > 0 ? 'connected' : 'trying';
  }

  /** Without the door of ShareTable behind it, the tunnel would lead to whatever else answers at that port. */
  look(door: OpenDoor): void {
    let way: Place['way'];
    // The file is being written just now. The next round is soon.
    try { way = this.#place.way; } catch { return; }
    const isShut = way !== null && !(door?.address === `https://${way.host}` && door.port === way.port);
    this.#shutSince = isShut ? this.#shutSince || Date.now() : 0;
    if (isShut) way = null;
    const wanted = way === null ? '' : `${way.program} ${way.id}`;
    if (wanted !== this.#runs) { void this.end(); this.#runs = wanted; [this.#nextAt, this.#pause] = [0, FIRST_PAUSE_MS]; }
    if (way === null || this.#child !== null || Date.now() < this.#nextAt) return;
    this.#start(way.program);
  }
  /** Resolves when the program is gone, because it holds our folder until then. */
  async end(): Promise<void> {
    const child = this.#child;
    this.#child = null;
    this.#lines.clear();
    this.#runs = '';
    if (child?.pid !== undefined && child.exitCode === null) {
      const gone = once(child, 'close');
      child.kill();
      this.#ending = Promise.race([gone, pause(LONGEST_END_MS, undefined, { ref: false }).then(() => { child.kill('SIGKILL'); return gone; })]);
    }
    await this.#ending;
  }

  #start(program: string): void {
    this.#startedAt = Date.now();
    this.#lines.clear();
    let child: ChildProcessByStdio<null, null, Readable>;
    // A file that can't be run at all is said at once and not later, for example one that is just being updated.
    try {
      // `--no-autoupdate`: whoever installed it updates it.
      child = this.#child = spawn(program, ['tunnel', '--no-autoupdate', '--config', this.#place.tunnelSettings, 'run'], { cwd: this.#place.folder, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    } catch (error) { this.#wait(error instanceof Error ? error.message : String(error)); return; }
    this.#place.tunnelRuns = child.pid ?? null;
    let rest = '';
    child.stderr.on('data', (part: Buffer) => {
      const lines = (rest + String(part)).split('\n');
      rest = (lines.pop() ?? '').slice(-LINE_LENGTH);
      if (child === this.#child) for (const line of lines) this.#hear(line);
    });
    const over = (why: string): void => {
      if (child !== this.#child) return;
      this.#child = null;
      this.#lines.clear();
      this.#wait(why);
    };
    child.on('error', (error) => { over(error.message); });
    child.on('close', (code) => { over(`code ${code}`); }); // no text
  }
  #wait(why: string): void {
    if (Date.now() - this.#startedAt > STABLE_MS) this.#pause = FIRST_PAUSE_MS;
    this.#nextAt = Date.now() + this.#pause;
    this.#pause = Math.min(this.#pause * 2, LONGEST_PAUSE_MS);
    this.#note(`The tunnel ended: ${why}`); // no text
  }
  #hear(line: string): void {
    const index = /\bconnIndex=(\d+)/.exec(line)?.[1];
    if (index !== undefined && line.includes('Registered tunnel connection')) this.#lines.add(index); // no text
    else if (index !== undefined && /Unregistered tunnel connection|Connection terminated|Lost connection|Serve tunnel error/.test(line)) this.#lines.delete(index);
    // Lines about single requests name the pages that people open. Those are nobody's business.
    if (/ (ERR|FTL) /.test(line) && !/\b(dest|originService|ingressRule)=/.test(line)) this.#note(`Tunnel: ${line.trim()}`); // no text
  }
}
