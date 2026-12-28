import { setImmediate } from 'node:timers/promises';
import { beforeAll, expect, it } from 'vitest';
import type { Actor, Id } from '@sharetable/shared';
import type { Database } from '../../src/db/open.ts';
import { inTransaction } from '../../src/db/open.ts';
import { pagesNow } from '../../src/data/viewLinks/known.ts';
import { Look, openLink, opensPage } from '../../src/data/viewLinks/open.ts';
import type { LinkContext } from '../../src/data/viewLinks/open.ts';
import { pausing } from '../../src/data/viewLinks/pause.ts';
import { linkById } from '../../src/data/viewLinks/rows.ts';
import { list, source, when } from '../pages/studio.ts';
import { shop } from './shop.ts';
import type { Shop } from './shop.ts';

/** What is remembered between two requests, and what each of them has to look at. */
let s: Shop;
let other: Id<'page'>;
beforeAll(async () => { s = await shop(); await s.withoutGuest(); other = await s.page(list(source(s.tasks, [s.name, s.total])), 'Other'); }, 60_000);
const schemaNow = () => s.running.parts.store.memory.schema(s.base as Id<'base'>)!;
const published = (id: string) => String(s.db.prepare('SELECT published FROM pages WHERE id = ?').get(id)?.['published']);

it('is what a page is, only as long as its text, the tables and the rules for everyone are the same', async () => {
  const now = () => pagesNow(s.db, schemaNow())(published(other));
  const first = now();
  expect(now()).toBe(first);
  // The whole digest: from a part of it somebody could work out a harmless and a harmful formula that have the same.
  expect(Buffer.from(first.fingerprint!, 'base64url')).toHaveLength(32);
  const rule = await s.must('ada', 'PUT', `${s.inBase}/record-rules`, { principal: { type: 'everyone' }, tableId: s.tasks, records: when(s.name, 'is', 'Roof') });
  const ruled = now();
  expect(ruled.fingerprint).not.toBe(first.fingerprint);
  await s.must('ada', 'DELETE', `${s.inBase}/rules/${rule.id}`);
  expect(now().fingerprint).toBe(first.fingerprint);
  await s.must('ada', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${s.total}`, { field: { type: 'formula', options: { formula: `{${s.price}} * 5` } } });
  expect(now().fingerprint).not.toBe(first.fingerprint);
  await s.save(other, list(source(s.tasks, [s.name])));
  const changed = now();
  await s.publish(await s.readDraft(other));
  expect(now().fingerprint).not.toBe(changed.fingerprint);
});

it('are the rights of whoever keeps the link open, until anything is written, and never what a transaction may take back', async () => {
  const { store, ports } = s.running.parts;
  const access = ports.access as unknown as { can(actor: Actor, ...asked: unknown[]): { allowed: boolean }; createGate: LinkContext['createGate'] };
  let gates = 0;
  const asked: string[] = [];
  /** The same database, but it tells which questions it gets. */
  const db = new Proxy(s.db, {
    get(target, name) {
      const found: unknown = Reflect.get(target, name, target);
      if (name !== 'prepare') return typeof found === 'function' ? (found as () => unknown).bind(target) : found;
      return (sql: string) => {
        const statement = target.prepare(sql);
        const told = <T>(ask: (...values: never[]) => T) => (...values: never[]): T => { asked.push(sql); return ask.apply(statement, values); };
        return { get: told(statement.get), all: told(statement.all), run: told(statement.run) };
      };
    },
  }) as Database;
  const context = {
    store: new Proxy(store, { get: (target, name) => { if (name === 'db') return db; const found: unknown = Reflect.get(target, name, target); return typeof found === 'function' ? (found as () => unknown).bind(target) : found; } }),
    createGate: (...one: Parameters<LinkContext['createGate']>) => { gates += 1; return access.createGate(...one); },
    may: (actor: Actor, ...more: unknown[]) => access.can(actor, ...more).allowed, isAllowed: () => true,
  } as LinkContext;
  const { id } = await s.linkTo([s.jobsPage, other]);
  const link = linkById(s.db, id as Id<'viewLink'>)!;
  const looks = (): number => { const before = gates; expect(opensPage(context, new Look(context, link.interfaceId), link, s.jobsPage)).toBe(true); return gates - before; };
  expect([looks(), looks(), looks()]).toEqual([1, 0, 0]);
  await s.change(s.roof, { [s.hours]: 3 });
  expect([looks(), looks()]).toEqual([1, 0]);
  await s.change(s.roof, { [s.hours]: 4 });
  inTransaction(s.db, () => { expect([looks(), looks()]).toEqual([1, 1]); });
  // Only the page that is asked for: the question for all pages of the interface comes when the link is opened.
  const all = () => asked.filter((sql) => /FROM pages WHERE interface_id = \?/.test(sql)).length;
  expect(all()).toBe(0);
  expect(openLink(context, new Look(context, link.interfaceId), link)?.pages).toHaveLength(2);
  expect(all()).toBe(1);
});

it('lets others go on while it looks at many pages', async () => {
  const pause = pausing();
  let turns = 0;
  void setImmediate().then(() => { turns += 1; });
  await pause();
  expect(turns).toBe(0);
  for (const end = performance.now() + 20; performance.now() < end;);
  await pause();
  expect(turns).toBe(1);
});
