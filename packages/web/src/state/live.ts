import { LIVE_CLOSE, LIVE_LIMITS, LIVE_PATH } from '@sharetable/shared';
import type { Id, LiveMessage, LiveRequest } from '@sharetable/shared';
import { doorFor, realBase } from '../api/door.ts';
import { isByLink } from '../api/linkDoor.ts';
import { loadSession, session } from './session.ts';

const PATIENCE_MS = 500;
/** `againByLink`: the same for a page that somebody opened by link. The rest of the app hears nothing of it, because it would ask who is signed in. */
export type News = LiveMessage | { type: 'again' } | { type: 'againByLink' };
/** `baseId`: also one behind a page, see `../api/door.ts`. */
interface Wish { baseId: Id<'base'>; tableId: Id<'table'>; records: ReadonlySet<Id<'record'>> }
/** One tab has one connection. `again`: it was away, so everything on the screen has to be fetched anew. */
class LiveConnection {
  readonly #listeners = new Set<(news: News) => void>();
  readonly #wishes = new Map<symbol, Wish>();
  #base: Id<'base'> | null = null;
  #stays = false;
  #isPaused = false;
  #socket: WebSocket | null = null;
  #isReady = false;
  #wasAway = false;
  #tries = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** The server answers each request with "watching". One at a time, so it is clear which one an answer belongs to. */
  #sent = false;
  #changed = false;
  #waiting: (() => void)[] = [];
  #asked: (() => void)[] = [];

  listen(listener: (news: News) => void): () => void { this.#listeners.add(listener); return () => { this.#listeners.delete(listener); }; }
  /** The base that is open. Its structure and rights are followed even when no table is. */
  open(baseId: Id<'base'> | null): void {
    if (baseId === this.#base) return;
    this.#base = baseId;
    this.#ask();
  }
  /** Connects even while no base is open, because the number at the bell comes this way too. Until `close`. */
  stay(): void { this.#stays = true; if (!this.#socket) { clearTimeout(this.#timer); this.#connect(); } }
  /** Follows a table and these records of it. The promise is there when nothing can be missed any more. Without a connection nobody waits long, and hears `again` as soon as there is one. */
  watch(key: symbol, wish: Wish | null): Promise<void> {
    // Whoever only has a link gets no connection. Their page calls `againByLink` now and then.
    if (wish && isByLink(wish.baseId)) return Promise.resolve();
    if (wish) this.#wishes.set(key, wish); else this.#wishes.delete(key);
    if (!this.#isReady && (this.#wasAway || !wish)) { this.#ask(); return Promise.resolve(); }
    return new Promise((resolve) => {
      if (this.#isReady) this.#waiting.push(resolve);
      else {
        // The first connection stands within a moment, as a rule.
        const tooLate = setTimeout(() => { this.#wasAway = true; resolve(); }, PATIENCE_MS);
        this.#waiting.push(() => { clearTimeout(tooLate); resolve(); });
      }
      this.#ask();
    });
  }
  /** While the session is over: no connection, but what is followed stays known. */
  pause(): void {
    if (this.#isPaused) return;
    this.#isPaused = true;
    clearTimeout(this.#timer);
    this.#leave();
    this.#gone();
  }
  /** Everything on the screen is from before. It is fetched at once, and again when nothing more can be missed. */
  resume(): void {
    if (!this.#isPaused) return;
    this.#isPaused = false; this.#wasAway = true; this.#tries = 0;
    if (this.#base || this.#stays) this.#connect();
    this.#tell({ type: 'again' });
  }
  /** The page is asked for anew, because nobody says here what has changed. */
  againByLink(): void { this.#tell({ type: 'againByLink' }); }
  close(): void {
    clearTimeout(this.#timer);
    this.#base = null; this.#stays = false; this.#wishes.clear(); this.#tries = 0; this.#wasAway = false;
    this.#leave();
    this.#gone();
  }

  #ask(): void {
    if (!this.#base) return;
    this.#changed = true;
    if (!this.#socket) { this.#connect(); return; }
    // Several wishes from one moment become one request.
    queueMicrotask(() => { this.#send(); });
  }
  #send(): void {
    // A socket that is closing takes nothing more, and the next one asks again.
    if (!this.#changed || this.#sent || !this.#isReady || !this.#base || this.#socket?.readyState !== WebSocket.OPEN) return;
    // One table can be on the screen through several doors, and each is followed for itself.
    const tables = new Map<string, Wish>();
    for (const wish of this.#wishes.values()) {
      const key = `${wish.baseId} ${wish.tableId}`;
      if (realBase(wish.baseId) === this.#base) tables.set(key, { ...wish, records: new Set([...tables.get(key)?.records ?? [], ...wish.records]) });
    }
    let room: number = LIVE_LIMITS.records;
    const request: LiveRequest = { type: 'watch', baseId: this.#base, tables: [...tables.values()].slice(0, LIVE_LIMITS.tables).map(({ baseId, tableId, records }) => {
      const named = [...records].slice(0, room);
      room -= named.length;
      const door = doorFor(baseId);
      return { tableId, ...(door ? { door } : {}), records: named };
    }) };
    this.#changed = false; this.#sent = true;
    this.#asked = this.#waiting; this.#waiting = [];
    this.#socket.send(JSON.stringify(request));
  }
  #connect(): void {
    if (this.#isPaused) return;
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${LIVE_PATH}`);
    this.#socket = socket;
    socket.onmessage = ({ data }) => { if (socket === this.#socket) this.#hear(JSON.parse(String(data)) as LiveMessage); };
    socket.onclose = ({ code }) => {
      if (socket !== this.#socket) return;
      this.#gone();
      this.#wasAway = true;
      // It can be there again already, for example through another tab. If not, this connection is paused by then.
      if (code === LIVE_CLOSE.sessionEnded) { void loadSession().then(() => { if (!this.#socket) this.#comeBack(); }); return; }
      this.#comeBack();
    };
  }
  #comeBack(): void {
    clearTimeout(this.#timer);
    if (this.#isPaused || (!this.#base && !this.#stays)) return;
    // 1, 2, 4 … 30 seconds, and not all browsers at the same moment.
    this.#timer = setTimeout(() => { this.#connect(); }, Math.min(30_000, 1000 * 2 ** this.#tries) * (0.7 + Math.random() * 0.6));
    this.#tries += 1;
  }
  #hear(message: LiveMessage): void {
    if (message.type === 'ready') {
      this.#isReady = true; this.#changed = true; this.#tries = 0;
      if (this.#wasAway) { this.#wasAway = false; this.#waiting.push(() => { this.#tell({ type: 'again' }); }); }
      this.#send();
    } else if (message.type === 'watching') {
      this.#sent = false;
      const answered = this.#asked; this.#asked = [];
      for (const resolve of answered) resolve();
      this.#send();
    }
    this.#tell(message);
  }
  #tell(news: News): void { for (const listener of [...this.#listeners]) listener(news); }
  /** One that is still being set up is closed as soon as it stands. Earlier the browser would call it an error. */
  #leave(): void {
    const socket = this.#socket;
    if (socket?.readyState === WebSocket.CONNECTING) socket.onopen = () => { socket.close(); }; else socket?.close();
  }
  #gone(): void {
    this.#socket = null; this.#isReady = false; this.#sent = false;
    const waiting = [...this.#asked, ...this.#waiting]; this.#asked = []; this.#waiting = [];
    for (const resolve of waiting) resolve();
  }
}
export const live = new LiveConnection();
session.subscribe(() => { const { state } = session.get(); if (state === 'ended') live.pause(); else if (state === 'signedIn') live.resume(); });
