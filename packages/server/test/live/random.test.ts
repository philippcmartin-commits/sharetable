import { Agent, request } from 'node:http';
import { afterAll, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { ApiRecord, FilterGroup, Id, LiveMessage } from '@sharetable/shared';
import { recalculate } from '../../src/data/calculation/recalculate.ts';
import { createRecords, deleteRecords, restoreRecords, updateRecords } from '../../src/data/records/write.ts';
import { contentSite } from '../handlers/contentSite.ts';
import type { ContentSite, Member } from '../handlers/contentSite.ts';
import { baseId, c, gate, p, t, tables, where } from '../records/fixture.ts';
import { Screen, pause, rules, until } from './screen.ts';

type RecordId = Id<'record'>;
const { projects, tasks, contracts } = tables;
const WATCHED = [projects, tasks, contracts];
const all = gate();
const [SEED, STEPS] = [Number(process.env['SEED'] ?? 7), Number(process.env['STEPS'] ?? 15)];

// Not with fetch: in Node it waits up to half a second when a connection was idle for a moment, and this test asks hundreds of times.
const agent = new Agent({ keepAlive: true });
afterAll(() => { agent.destroy(); });
const post = (port: number, headers: Record<string, string>, path: string, body: unknown): Promise<{ status: number; body: any }> => new Promise((resolve, reject) => {
  const sent = request({ agent, port, host: '127.0.0.1', method: 'POST', path, headers: { ...headers, 'content-type': 'application/json' } }, async (answer) => {
    let text = '';
    for await (const chunk of answer) text += String(chunk);
    resolve({ status: answer.statusCode ?? 0, body: JSON.parse(text) });
  });
  sent.on('error', reject);
  sent.end(JSON.stringify(body));
});

function dice(seed: number) {
  let state = seed;
  const next = (max: number): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor((state / 2 ** 32) * max); };
  const pick = <T>(list: readonly T[]): T => list[next(list.length)] as T;
  return { next, pick, some: <T>(list: readonly T[], max: number): T[] => [...new Set(Array.from({ length: next(max + 1) }, () => pick(list)))] };
}
/** Everything in a text that must not get to the wrong person: record IDs, and the words of this test, each of which is used once. */
const marks = (text: string): string[] => text.match(/rec[A-Za-z0-9]{14}|word\d+x/g) ?? [];

/** A client that does what the protocol says: it puts its page together from the first query and from messages, and asks again only when told to. */
class Client {
  readonly who: Member;
  readonly screen: Screen;
  /** By table. null: this person can't read it. */ readonly page = new Map<Id<'table'>, Map<string, ApiRecord> | null>();
  readonly #port: number;
  /** The protocol: the newest time in which something was said about a record, and the time from which on answers for a table count. */
  readonly #times = new Map<string, number>();
  readonly #from = new Map<Id<'table'>, number>();
  constructor(who: Member, screen: Screen, port: number) { this.who = who; this.screen = screen; this.#port = port; }

  async ask(tableId: Id<'table'>): Promise<{ records: ApiRecord[]; readAt: number } | null> {
    const { status, body } = await post(this.#port, this.who.headers, `/api/v1/bases/${baseId}/tables/${tableId}/records/query`, { pageSize: 100 });
    if (status !== 200) return null;
    expect(body.cursor).toBeNull();
    return body;
  }
  async query(tableId: Id<'table'>): Promise<Map<string, ApiRecord> | null> {
    const answer = await this.ask(tableId);
    return answer && new Map(answer.records.map((record) => [record.id, record]));
  }
  /** An answer, maybe one that was under way for a long time. */
  merge(tableId: Id<'table'>, answer: Awaited<ReturnType<Client['ask']>>): boolean {
    if (!answer || answer.readAt < (this.#from.get(tableId) ?? 0)) return false;
    const old = this.page.get(tableId);
    const isNewer = (id: string): boolean => (this.#times.get(id) ?? 0) > answer.readAt;
    const page = new Map([...old ?? []].filter(([id]) => isNewer(id)));
    for (const record of answer.records) if (!isNewer(record.id)) { page.set(record.id, record); this.#times.set(record.id, answer.readAt); }
    this.page.set(tableId, page);
    return true;
  }
  async fetchAll(tableIds: readonly Id<'table'>[] = WATCHED): Promise<void> {
    for (const id of tableIds) { const answer = await this.ask(id); if (!answer) this.page.set(id, null); else expect(this.merge(id, answer)).toBe(true); }
  }
  watch(): Promise<unknown> { return this.screen.watch(Object.fromEntries(WATCHED.map((id) => [id, [...this.page.get(id)?.keys() ?? []]]))); }

  async take(messages: readonly LiveMessage[]): Promise<void> {
    let isNew = false;
    for (const message of messages) {
      if (message.type === 'access' || message.type === 'structure') for (const id of WATCHED) this.#from.set(id, message.readAt);
      if (message.type === 'access' || message.type === 'structure') { await this.fetchAll(); isNew = true; }
      if (message.type === 'table') {
        this.#from.set(message.tableId, message.readAt);
        await this.fetchAll([message.tableId]); isNew = true;
      }
      if (message.type !== 'records') continue;
      const page = this.page.get(message.tableId);
      if (!page) throw new Error('records of a table that was closed');
      for (const record of message.changed) { isNew ||= !page.has(record.id); page.set(record.id, record); this.#times.set(record.id, message.readAt); }
      for (const id of message.gone) { expect(page.delete(id)).toBe(true); this.#times.set(id, message.readAt); }
    }
    if (isNew) await this.watch();
  }
}

function writer(site: ContentSite, { next, pick, some }: ReturnType<typeof dice>) {
  const alive: Record<Id<'table'>, RecordId[]> = { [projects]: [], [tasks]: [], [contracts]: [] };
  const trash: { tableId: Id<'table'>; id: RecordId }[] = [];
  let words = 0;
  /** Some words are seen by nobody with a rule. */
  const word = (): string => { words += 1; return `${pick(['', '', 'secret ', 'blue '])}word${words}x`; };
  const link = (tableId: Id<'table'>, max: number): RecordId[] => alive[tableId]?.length ? some(alive[tableId], max) : [];
  const cells = (tableId: Id<'table'>): Record<string, unknown> => {
    if (tableId === contracts) return pick([{ [c.title]: word() }, { [c.project]: link(projects, 1) }]);
    if (tableId === tasks) return pick([{ [t.title]: word() }, { [t.notes]: word() }, { [t.project]: link(projects, 1) }, { [t.mentions]: link(projects, 3) }, { [t.blocks]: link(tasks, 2) }, { [t.title]: word(), [t.project]: link(projects, 1) }]);
    return pick([{ [p.name]: word() }, { [p.name]: word() }, { [p.budget]: next(5) }, { [p.tasks]: link(tasks, 3) }, { [p.budget]: null }]);
  };
  return {
    /** Always a real change, so there is something to deliver. */
    writeSurely(): void { updateRecords(site.store, all, { tableId: contracts, records: [{ id: pick(alive[contracts] ?? []), fields: { [c.title]: word() } }] }); },
    write(): void {
      const tableId = pick([projects, projects, tasks, tasks, contracts]);
      const kind = next(10);
      const ids = alive[tableId] ?? [];
      if (kind < 2 || ids.length < 4) { ids.push(...createRecords(site.store, all, { tableId, records: [{ fields: { ...cells(tableId) } }] }).records.map((record) => record.id)); return; }
      if (kind === 2) {
        const id = pick(ids);
        deleteRecords(site.store, all, { tableId, ids: [id] });
        ids.splice(ids.indexOf(id), 1);
        trash.push({ tableId, id });
        return;
      }
      if (kind === 3 && trash.length > 0) {
        const [back] = trash.splice(next(trash.length), 1);
        if (!back) return;
        restoreRecords(site.store, all, { tableId: back.tableId, ids: [back.id] });
        alive[back.tableId]?.push(back.id);
        return;
      }
      updateRecords(site.store, all, { tableId, records: some(ids, 3).concat(ids[0] ?? []).filter((id, index, list) => list.indexOf(id) === index).map((id) => ({ id, fields: cells(tableId) })) });
    },
  };
}

const ROWS: Record<Id<'table'>, (FilterGroup | 'all' | 'none')[]> = {
  [projects]: ['all', 'none', where(p.name, 'doesNotContain', 'secret'), where(p.name, 'doesNotContain', 'blue'), where(p.budget, 'isEmpty'), where(p.tasks, 'doesNotContain', 'secret')],
  [tasks]: ['all', 'none', where(t.title, 'doesNotContain', 'secret'), where(t.project, 'doesNotContain', 'blue'), where(t.mentions, 'doesNotContain', 'secret'), where(t.notes, 'isEmpty')],
  [contracts]: ['all', where(c.project, 'doesNotContain', 'secret'), where(c.title, 'doesNotContain', 'blue')],
};

it('what a client puts together from messages is what a query gives this person, and no message holds anything else', async () => {
  const site = await contentSite({ recalculate, live: { delayMs: 2, changedAtOnce: 4, messagesPerMinute: 100_000 } });
  site.limits.records = 1_000_000;
  const lookup = site.w.db.prepare("INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, 'lookup', ?, 60, 't')");
  const looks = [newId('field'), newId('field'), newId('field')] as const;
  lookup.run(looks[0], projects, 'mentions', JSON.stringify({ linkFieldId: p.tasks, targetFieldId: t.mentions, filter: null }));
  lookup.run(looks[1], contracts, 'titles', JSON.stringify({ linkFieldId: c.project, targetFieldId: p.tasks, filter: null }));
  lookup.run(looks[2], tasks, 'deep', JSON.stringify({ linkFieldId: t.project, targetFieldId: looks[0], filter: null }));
  site.w.db.prepare('UPDATE fields SET options = ? WHERE id = ?').run(JSON.stringify({ formula: `{${t.title}}`, result: 'text', timeZone: 'UTC' }), t.label);
  site.store.memory.schemaChanged(baseId);

  const random = dice(SEED);
  const { next, pick } = random;
  const { write, writeSurely } = writer(site, random);
  for (let index = 0; index < 25; index += 1) write();
  const rule = rules(site);
  const members = [];
  for (const [index, role] of ['owner', 'editor', 'editor', 'viewer', null].entries()) members.push(await site.member(`Person${index}`, role));
  const changeRights = (who: Member): void => {
    const tableId = pick(WATCHED);
    const kind = next(8);
    if (kind < 4) rule.rows(who.id, tableId, pick(ROWS[tableId] ?? []));
    else if (kind < 6) rule.field(who.id, pick([p.name, p.tasks, p.budget, t.title, t.project, t.mentions, c.project, ...looks]), pick(['hidden', 'hidden', 'readOnly', 'editable'] as const));
    else if (kind === 6) rule.role(who.id, 'table', tableId, pick(['none', 'viewer', null]));
    else rule.role(who.id, 'base', baseId, pick(['none', 'viewer', 'editor', 'editor']));
  };
  // The first keeps every right, so there is always someone who sees all of it.
  for (const who of members.slice(1, 4)) for (let index = 0; index < 3; index += 1) changeRights(who);

  const clients = await Promise.all(members.map(async (who) => new Client(who, await Screen.open(site, who), site.port)));
  for (const client of clients) { await client.fetchAll(); await client.watch(); client.screen.take(); }

  let [told, quiet] = [0, 0];
  const settled = async (): Promise<void> => {
    await until('the delivery', () => site.live.isIdle);
    await pause(10);
  };
  for (let step = 0; step < STEPS; step += 1) {
    const rightsOf = next(4) === 0 ? pick(members.slice(1)) : null;
    const old = clients.map((client) => new Map(client.page));
    // Read now, but it arrives only after the messages.
    const late = await Promise.all(clients.map(async (client) => { const id = pick(WATCHED); return { id, answer: await client.ask(id) }; }));
    for (let writes = next(4); writes > 0; writes -= 1) write();
    writeSurely();
    // Mostly nobody tells the live part. It has to notice by itself.
    if (rightsOf) { changeRights(rightsOf); if (next(3) === 0) site.live.accessChanged(); }
    await settled();
    for (const [index, client] of clients.entries()) {
      const now = new Map<Id<'table'>, Map<string, ApiRecord> | null>();
      for (const id of WATCHED) now.set(id, await client.query(id));
      const text = client.screen.texts.splice(0).join('\n');
      const messages = client.screen.takeTimed();
      const hint = `seed ${SEED}, step ${step}, person ${index}`;
      const page = (one: typeof now): unknown => WATCHED.map((id) => { const rows = one.get(id); return rows && [...rows.values()]; });
      const allowed = new Set([...marks(JSON.stringify(page(now))), ...WATCHED.flatMap((id) => [...old[index]?.get(id)?.keys() ?? []])]);
      expect(marks(text).filter((mark) => !allowed.has(mark)), hint).toEqual([]);
      // Whoever sees no difference isn't told that there was one.
      for (const id of WATCHED) {
        const rows = now.get(id);
        if (JSON.stringify(rows && [...rows]) !== JSON.stringify(client.page.get(id) && [...client.page.get(id) ?? []])) continue;
        expect(messages.filter((message) => 'tableId' in message && message.tableId === id), hint).toEqual([]);
        if (rows) quiet += 1;
      }
      told += messages.filter((message) => message.type === 'records').length;
      await client.take(messages);
      const { id: lateTable, answer } = late[index]!;
      if (client.page.get(lateTable)) client.merge(lateTable, answer);
      for (const id of WATCHED) expect(client.page.get(id) && Object.fromEntries(client.page.get(id) ?? []), hint).toEqual(now.get(id) && Object.fromEntries(now.get(id) ?? []));
    }
  }
  // Otherwise the test would say little. `quiet` counts only tables that the person can open.
  expect(told).toBeGreaterThan(STEPS);
  expect(quiet).toBeGreaterThan(STEPS);
  expect([site.liveLogs, clients.map(({ screen }) => screen.closed)]).toEqual([[], clients.map(() => null)]);
}, 60_000);
