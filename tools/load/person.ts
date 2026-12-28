import { LIVE_CLOSE } from '../../packages/shared/src/index.ts';
import type { ApiRecord, LiveMessage, QueryAnswer, WriteAnswer } from '../../packages/shared/src/index.ts';
import type { Client } from '../browser/client.ts';
import { Times } from './ledger.ts';
import type { Ledger } from './ledger.ts';

export interface Place { url: string; baseId: string; tableId: string; /** The field of each person, by number. */ own: readonly string[]; title: string; status: string }
/** How often what is done, out of 100. The rest edits a cell. */
const OFTEN = { scroll: 8, search: 6, create: 5, history: 4, comment: 4, many: 3 } as const;
const PAGE = 100;

export class Person {
  readonly times = new Map<string, Times>();
  readonly errors: string[] = [];
  readonly #number: number;
  readonly #client: Client;
  readonly #place: Place;
  readonly #ledger: Ledger;
  readonly #everyone: readonly Person[];
  #socket: WebSocket | null = null;
  #screen: string[] = [];
  #cursor: string | null = null;
  #value = 0;
  #isWatching = Promise.withResolvers<void>();
  constructor(number: number, client: Client, place: Place, ledger: Ledger, everyone: readonly Person[]) { this.#number = number; this.#client = client; this.#place = place; this.#ledger = ledger; this.#everyone = everyone; }

  get #records(): string { return `/bases/${this.#place.baseId}/tables/${this.#place.tableId}/records`; }
  sees(record: string): boolean { return this.#screen.includes(record); }

  /** As the app does it: watch, then read, then watch again with what is on the screen. */
  async arrive(): Promise<void> {
    const { url } = this.#place;
    this.#socket = new (WebSocket as unknown as new (url: string, options: object) => WebSocket)(`${url.replace('http', 'ws')}/api/v1/live`, { headers: { origin: url, cookie: this.#client.cookie } });
    // Confirming the password gives the session a new secret and ends the connection. The app connects again, and so does this.
    this.#socket.onclose = ({ code }) => {
      this.#ledger.leaves(this.#number);
      if (code === LIVE_CLOSE.sessionEnded) void this.#timed('connect again', () => this.arrive()); else this.errors.push(`the live connection was closed with ${code}`);
    };
    this.#socket.onmessage = ({ data }) => { this.#hear(JSON.parse(String(data)) as LiveMessage); };
    await new Promise((resolve, reject) => {
      this.#socket?.addEventListener('message', resolve, { once: true });
      this.#socket?.addEventListener('error', () => { reject(new Error(`Person ${this.#number} can't connect`)); }, { once: true });
    });
    this.#screen = [];
    this.#isWatching = Promise.withResolvers<void>();
    this.#watch();
    await this.#isWatching.promise;
    await this.#turnTo(null);
  }
  leave(): void { if (this.#socket) { this.#socket.onclose = null; this.#socket.close(); } }

  #watch(): void { this.#socket?.send(JSON.stringify({ type: 'watch', baseId: this.#place.baseId, tables: [{ tableId: this.#place.tableId, records: this.#screen }] })); }
  #hear(message: LiveMessage): void {
    if (message.type === 'watching') this.#isWatching.resolve();
    if (message.type === 'records') for (const { id, fields } of message.changed) this.#ledger.seen(this.#number, id, fields);
    // Too much at once: the app fetches what is on the screen again, so this is the way in which these changes arrive.
    if (message.type === 'table') void this.#again();
  }
  async #again(): Promise<void> {
    if (this.#screen.length === 0) return;
    await this.#timed('read again', async () => { this.#take((await this.#query({})).records); });
  }
  #query(more: object): Promise<QueryAnswer> { return this.#client.send<QueryAnswer>('POST', `${this.#records}/query`, { pageSize: PAGE, ...more }); }
  #take(records: readonly ApiRecord[]): void { for (const { id, fields } of records) this.#ledger.seen(this.#number, id, fields); }
  /** null: back to the top, where most of them are most of the time. */
  async #turnTo(cursor: string | null): Promise<void> {
    this.#ledger.leaves(this.#number);
    this.#screen = [];
    const answer = await this.#query(cursor === null ? {} : { cursor });
    this.#screen = answer.records.map(({ id }) => id);
    this.#cursor = answer.cursor;
    this.#watch();
  }

  async #timed(what: string, work: () => Promise<unknown>): Promise<void> {
    const start = performance.now();
    try { await work(); } catch (error) { this.errors.push(`${what}: ${(error as Error).message.slice(0, 300)}`); return; }
    const times = this.times.get(what) ?? new Times();
    this.times.set(what, times);
    times.add(performance.now() - start);
  }

  /** One thing after the other until `end`, with a short breath in between. */
  async work(end: number): Promise<void> {
    while (performance.now() < end) {
      await this.#next(Math.random() * 100);
      await new Promise((resolve) => { setTimeout(resolve, 200 + Math.random() * 800); });
    }
  }
  async #next(dice: number): Promise<void> {
    let limit = 0;
    const is = (what: keyof typeof OFTEN): boolean => dice < (limit += OFTEN[what]);
    // Mostly near the top, so that several people are in the same records.
    const record = this.#screen[Math.floor(Math.random() ** 3 * this.#screen.length)];
    if (record === undefined) return this.#timed('scroll', () => this.#turnTo(null));
    const { title, status } = this.#place;
    if (is('scroll')) return this.#timed('scroll', () => this.#turnTo(this.#cursor !== null && Math.random() < 0.5 ? this.#cursor : null));
    if (is('search')) return this.#timed('search', () => this.#query({ search: ['harbour', 'poster', 'winter 1', 'sign'][Math.floor(Math.random() * 4)], pageSize: 50 }));
    if (is('create')) return this.#timed('create', () => this.#client.send('POST', this.#records, { records: [{ fields: { [title]: `New from ${this.#number}`, [status]: 'Planned' } }], convertText: true }));
    if (is('history')) return this.#timed('history', () => this.#client.send('GET', `${this.#records}/${record}/history`));
    if (is('comment')) return this.#timed('comment', () => this.#client.send('POST', `${this.#records}/${record}/comments`, { text: 'Looks good to me.' }));
    return is('many') ? this.#timed('edit 50', () => this.#edit(this.#screen.slice(0, 50))) : this.#timed('edit', () => this.#edit([record]));
  }
  async #edit(records: readonly string[]): Promise<void> {
    const field = this.#place.own[this.#number] ?? '';
    const value = this.#value += 1;
    for (const id of records) this.#ledger.sent(id, field, value, this.#everyone.flatMap((other, number) => (other !== this && other.sees(id) ? [number] : [])));
    const { records: written } = await this.#client.send<WriteAnswer>('PATCH', this.#records, { records: records.map((id) => ({ id, fields: { [field]: value } })) });
    if (written.length !== records.length) throw new Error('Some records are missing in the answer');
  }
}
