import { LIVE_CLOSE, liveRequestSchema } from '@sharetable/shared';
import type { Id, LiveMessage, LiveRequest } from '@sharetable/shared';
import type { AutomationNews } from './automations.ts';
import type { LiveOptions } from './limits.ts';
import type { Rights } from './rights.ts';
import type { Watch } from './watch.ts';

/** What is used of a WebSocket of the package "ws". */
export interface LiveSocket {
  readonly bufferedAmount: number;
  send(text: string): void; close(code: number): void; terminate(): void; ping(): void;
  on(event: 'message', listener: (data: Buffer, isBinary: boolean) => void): unknown;
  on(event: 'close' | 'pong', listener: () => void): unknown;
}

/** What the connection asks when the client sends something. false: too much for this person. */
interface Asks { message(): boolean; records(count: number): boolean; /** `wanted` is new. */ wants(): void }

/** One open screen: its socket, what it may send, and what it still has to be told. */
export class Connection {
  readonly secret: string;
  readonly userId: Id<'user'>;
  readonly since: string;
  watch: Watch | null = null;
  /** See `rightsOf`. */ rights: Rights;
  /** Takes the place of `watch` at the next delivery. */ wanted: LiveRequest | null = null;
  mustCheck = false;
  accessChanged = false;
  /** The number of unread notifications may be another one. */ inboxDue = false;
  /** Interfaces or pages of the watched base were changed. */ interfacesDue = false;
  /** What happened to the automations of the base. */ automations: AutomationNews | null = null;
  /** The number this person knows, and which runs their unread alerts are about. */ inbox: { unread: number; alerts: ReadonlySet<string> } = { unread: 0, alerts: new Set() };
  isOpen = true;
  /** How often something changed while its news were worked out. */ disturbed = 0;
  readonly #socket: LiveSocket;
  readonly #limits: LiveOptions;
  #answered = true;
  #stalledSince: number | null = null;

  constructor(socket: LiveSocket, person: { secret: string; userId: Id<'user'>; since: string; rights: Rights }, limits: LiveOptions, asks: Asks) {
    this.#socket = socket; this.#limits = limits;
    this.secret = person.secret; this.userId = person.userId; this.since = person.since; this.rights = person.rights;
    socket.on('pong', () => { this.#answered = true; });
    socket.on('close', () => { this.isOpen = false; });
    socket.on('message', (data, isBinary) => {
      if (!this.isOpen) return;
      if (!asks.message()) { this.close(LIVE_CLOSE.tooMany); return; }
      const request = isBinary ? null : read(data);
      if (!request) { this.close(LIVE_CLOSE.invalidMessage); return; }
      if (!asks.records(request.tables.reduce((sum, { records }) => sum + records.length, 0))) { this.close(LIVE_CLOSE.tooMany); return; }
      // Only the newest counts.
      this.wanted = request;
      asks.wants();
    });
  }
  isDue(): boolean {
    const hasCommits = this.watch !== null && this.watch.position < this.watch.feed.end;
    return this.isOpen && (hasCommits || this.wanted !== null || this.mustCheck || this.accessChanged || this.inboxDue || this.interfacesDue || this.automations !== null);
  }

  send(message: LiveMessage): void { if (this.isOpen) this.#socket.send(JSON.stringify(message)); }
  close(code: number): void { this.isOpen = false; this.#socket.close(code); }
  onGone(listener: () => void): void { this.#socket.on('close', listener); }
  cutOff(): void { this.isOpen = false; this.#socket.terminate(); }

  /** Asks for a sign of life. Whoever didn't answer the last time is gone. */
  ping(): void {
    if (!this.#answered) { this.cutOff(); return; }
    this.#answered = false;
    this.#socket.ping();
  }
  /** Too much is still on its way. Then nothing new is added until the client has read, and after a while it is cut off. */
  isStalled(): boolean {
    if (this.#socket.bufferedAmount <= this.#limits.unsentBytes) { this.#stalledSince = null; return false; }
    const now = performance.now();
    this.#stalledSince ??= now;
    if (now - this.#stalledSince > this.#limits.stalledMs) this.cutOff();
    return true;
  }
}

function read(data: Buffer): LiveRequest | null {
  try { return liveRequestSchema.safeParse(JSON.parse(data.toString('utf8'))).data ?? null; } catch { return null; }
}
