import { monitorEventLoopDelay } from 'node:perf_hooks';
import { setTimeout } from 'node:timers/promises';
import type { Id } from '@sharetable/shared';
import { expect, it } from 'vitest';
import type { LinkField } from '../../../src/data/memory/schema.ts';
import type { Stage } from '../../../src/data/memory/stage.ts';
import { emptyRecord } from '../../../src/data/records/create.ts';
import { setLinks } from '../../../src/data/records/links.ts';
import { house } from '../house.ts';

/** How long everybody waits while a sync looks for names. The README of syncs says 0.15 seconds at most. With this sync paused the same save takes 0.01 seconds. */
const [LINKS, HERE, TASKS] = [5, 10_000, 2000];
const text = (name: string) => ({ name, type: 'text', options: {} });

it('one saved record in a table with many names does not make everybody wait', async () => {
  const h = await house();
  const { work, clients } = h;
  const firms = await h.table(work.base, 'Firms', [text('Firm')]);
  const links: Id<'field'>[] = [];
  for (let nr = 0; nr < LINKS; nr += 1) links.push(await h.field(work.base, work.tasks, { name: `For ${nr}`, type: 'link', options: { tableId: firms.id, withReverse: false, single: false } }));
  const elm = await work.add(firms.id, { [firms.fields[0]!]: 'Elm' });
  const copy = await h.sync([work.name, ...links]);
  const own = await h.table(clients, 'Own', [text('Name')]);
  // Straight into the store: 50 records at a time through the API would take longer than the test.
  const some = async (base: Id<'base'>, table: Id<'table'>, count: number, fill: (stage: Stage, id: Id<'record'>, nr: number) => void): Promise<Id<'record'>[]> => {
    const { store } = work.running.parts;
    await store.memory.ready(table);
    return store.transaction(base, { userId: null, via: 'import' }, (stage) => Array.from({ length: count }, (_, nr) => { const { id } = emptyRecord(stage, table, null); fill(stage, id, nr); return id; }), (ids) => ids);
  };
  // Two of them are called Elm, so that name stays open.
  const ids = await some(clients, own.id, HERE, (stage, id, nr) => { stage.setCell(own.id, id, own.fields[0]!, nr < 2 ? 'Elm' : `Firm ${nr}`, true); });
  await some(work.base as Id<'base'>, work.tasks, TASKS, (stage, id, nr) => { stage.setCell(work.tasks, id, work.name, `Task ${nr}`, true); for (const link of links) setLinks(stage, stage.schema.fields.get(link) as LinkField, id, [elm]); });
  await h.settled();
  for (const [nr, link] of links.entries()) await work.must('ada', 'POST', `${h.syncsOf(clients)}/${copy.id}/names`, { namesFieldId: copy.of(link), table: { id: own.id }, makes: false, name: `N${nr}` });
  await h.settled();
  const delay = monitorEventLoopDelay({ resolution: 5 });
  await setTimeout(50);
  delay.enable();
  await h.change(clients, own.id, ids[9]!, { [own.fields[0]!]: 'Something else' });
  await h.settled();
  await setTimeout(20);
  delay.disable();
  expect(delay.max / 1e6).toBeLessThan(500);
}, 60_000);
