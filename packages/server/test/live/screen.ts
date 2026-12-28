import { afterEach } from 'vitest';
import { newId } from '@sharetable/shared';
import type { FieldAccess, FilterGroup, Id, LiveMessage } from '@sharetable/shared';
import type { ContentSite, Member } from '../handlers/contentSite.ts';
import { baseId } from '../records/fixture.ts';

type Untimed<M> = M extends LiveMessage ? Omit<M, 'readAt'> : never;
/** A message without its time. */
export type News = Untimed<LiveMessage>;
type Records = Extract<News, { type: 'records' }>;

export async function until<T>(what: string, test: () => T | undefined | null | false, ms = 15_000): Promise<T> {
  const end = performance.now() + ms;
  for (;;) {
    const found = test();
    if (found !== undefined && found !== null && found !== false) return found;
    if (performance.now() > end) throw new Error(`Waited too long for ${what}`);
    await pause(2);
  }
}
export const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

const opened = new Set<Screen>();
afterEach(async () => {
  for (const screen of opened) screen.socket.close();
  for (const screen of opened) await until('the goodbye', () => screen.closed !== null);
  opened.clear();
});

/** An open screen: a WebSocket of Node with the cookie of this person. */
export class Screen {
  /** As they came, for looking for anything that should not be there. */ readonly texts: string[] = [];
  readonly #messages: LiveMessage[] = [];
  #last = 0;
  #acks = 0;
  #fresh: readonly Id<'table'>[] = [];
  /** The same through pages. */ freshPages: Extract<LiveMessage, { type: 'watching' }>['pages'];
  readonly #problems: string[] = [];
  /** The code of the end. */ closed: number | null = null;
  readonly socket: WebSocket;
  readonly #site: ContentSite;
  constructor(site: ContentSite, headers: Record<string, string>) {
    this.#site = site;
    opened.add(this);
    // Node takes headers here, browsers don't.
    this.socket = new (WebSocket as unknown as new (url: string, options: object) => WebSocket)(`ws://127.0.0.1:${site.port}/api/v1/live`, { headers });
    this.socket.onmessage = ({ data }) => {
      this.texts.push(String(data));
      const message = JSON.parse(String(data)) as LiveMessage;
      // Every message has its time, and none is from before the last one.
      if (!(message.readAt >= this.#last)) this.#problems.push(`${message.type} at ${message.readAt} after ${this.#last}`);
      this.#last = message.readAt;
      if (message.type === 'watching') { this.#acks += 1; this.#fresh = message.tables; this.freshPages = message.pages; } else this.#messages.push(message);
    };
    this.socket.onclose = ({ code }) => { this.closed = code; };
    this.socket.onerror = () => {};
  }
  static async open(site: ContentSite, member: Pick<Member, 'headers'>): Promise<Screen> {
    const screen = new Screen(site, member.headers);
    await until('the connection', () => screen.#messages.length > 0 || screen.closed !== null);
    return screen;
  }
  get waiting(): readonly LiveMessage[] { return this.#messages; }
  /** Tables that the last watch brought in. */ get fresh(): readonly Id<'table'>[] { return this.#fresh; }
  send(message: unknown): void { this.socket.send(typeof message === 'string' ? message : JSON.stringify(message)); }
  /** Comes back when the server has taken it over. */
  async watch(tables: Partial<Record<Id<'table'>, readonly string[]>>, base: Id<'base'> = baseId): Promise<this> {
    return this.watchAll(Object.entries(tables).map(([tableId, records]) => ({ tableId, records })), base);
  }
  /** With doors. */
  async watchAll(tables: readonly object[], base: Id<'base'>): Promise<this> {
    const acks = this.#acks;
    this.send({ type: 'watch', baseId: base, tables });
    await until('the watch', () => this.#acks > acks || this.closed !== null);
    return this;
  }
  /** Everything since the last call. Waits for the server and not for a time, so that a busy PC doesn't cut it short. */
  async news(): Promise<News[]> {
    await until('the delivery', () => this.#site.live.isIdle);
    // What was sent still has to come through the socket. Turns of the event loop count for that, not one time span: a busy PC can use it up in a single turn.
    for (let turn = 0; turn < 5; turn += 1) await pause(3);
    return this.take();
  }
  take(): News[] { return this.takeTimed().map(({ readAt: _, ...news }) => news as News); }
  takeTimed(): LiveMessage[] {
    if (this.#problems.length > 0) throw new Error(this.#problems.join());
    return this.#messages.splice(0);
  }
}

/** Short form: [table or type, changed IDs, gone IDs]. */
export const brief = (messages: readonly News[]): unknown[] => messages.map((message) => (message.type === 'records' ? [message.tableId, message.changed.map((record) => record.id), message.gone] : message));
export const changedIn = (messages: readonly News[], tableId: Id<'table'>): Records['changed'] => messages.flatMap((message) => (message.type === 'records' && message.tableId === tableId ? message.changed : []));

/** Rules written straight into the database, as if somebody had saved them. */
export function rules({ w: { db } }: ContentSite) {
  return {
    rows(who: Id<'user'>, tableId: Id<'table'>, records: FilterGroup | 'all' | 'none'): void {
      db.prepare("DELETE FROM record_rules WHERE principal_type = 'user' AND principal_id = ? AND table_id = ?").run(who, tableId);
      db.prepare("INSERT INTO record_rules (id, principal_type, principal_id, table_id, records) VALUES (?, 'user', ?, ?, ?)").run(newId('rule'), who, tableId, JSON.stringify(records));
    },
    field(who: Id<'user'>, fieldId: Id<'field'>, access: FieldAccess): void {
      db.prepare("DELETE FROM field_rules WHERE principal_type = 'user' AND principal_id = ? AND field_id = ?").run(who, fieldId);
      db.prepare("INSERT INTO field_rules (id, principal_type, principal_id, field_id, access) VALUES (?, 'user', ?, ?, ?)").run(newId('rule'), who, fieldId, access);
    },
    role(who: Id<'user'>, level: 'base' | 'table', id: string, role: string | null): void {
      db.prepare('DELETE FROM role_grants WHERE principal_id = ? AND scope_id = ?').run(who, id);
      if (role) db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, 'user', ?, ?, ?, ?, 't')").run(newId('grant'), who, level, id, role);
    },
  };
}
