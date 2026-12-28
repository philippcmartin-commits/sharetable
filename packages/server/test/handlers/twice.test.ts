import { expect, it } from 'vitest';
import type { Actor, BodyOf, Id } from '@sharetable/shared';
import { structureHandlers } from '../../src/handlers/structure.ts';
import type { StructureParts } from '../../src/handlers/structure.ts';
import { savedTogether } from '../../src/db/together.ts';
import { signedIn } from '../access/world.ts';
import { p, tables } from '../records/fixture.ts';
import { input, workshop } from '../structure/workshop.ts';
import { contentSite } from './contentSite.ts';

/** The first answer got lost on the way, so the app asks the same again. */
it('a comment that is sent again with its key is there once, and nobody is told twice', async () => {
  const s = await contentSite();
  const comments = `${tables.projects}/records/${s.create(tables.projects, { [p.name]: 'House' })}/comments`;
  const [cora, vera] = [await s.member('Cora', 'commenter'), await s.member('Vera', 'viewer')];
  cora.headers['idempotency-key'] = 'one';
  const body = { text: `Look @[${vera.id}]` };
  const [first, second] = [await cora.send('POST', comments, body), await cora.send('POST', comments, body)];
  expect([first.status, second.body.id]).toEqual([200, first.body.id]);
  expect((await vera.send('GET', comments)).body.comments).toHaveLength(1);
  expect((await vera.send('GET', '/api/v1/me/inbox/count')).body).toEqual({ unread: 1 });
  expect((await cora.send('POST', comments, { text: 'Another' })).code).toBe('idempotencyMismatch');
  // Someone else's key is another key.
  vera.headers['idempotency-key'] = 'one';
  expect((await vera.send('POST', comments, body)).code).toBe('notAllowed');
  cora.headers['idempotency-key'] = 'two';
  expect((await cora.send('POST', comments, body)).body.id).not.toBe(first.body.id);
});

function office() {
  const w = workshop();
  const parts = { ...w.context, createGate: (actor: Actor) => w.as(actor).gate, access: w.service } as unknown as StructureParts;
  const { createTable } = structureHandlers(parts);
  const make = (name: string, idempotencyKey: string | undefined, who: Id<'user'> = w.owner) => {
    const body = { name, description: '', fields: [input('Name', 'text'), input('Double', 'formula', { formula: '1 + 1' }), input('Size', 'number', { precision: 0 })] } as BodyOf<'createTable'>;
    return createTable({ params: { baseId: w.base.id }, body, idempotencyKey, actor: signedIn(who), note: () => {} } as unknown as Parameters<typeof createTable>[0]);
  };
  const names = (): string[] => [...w.schema().tables.values()].map((table) => table.name);
  return { ...w, make, names };
}
it('a table that is asked for again with its key is made once and answered the same', () => {
  const o = office();
  const first = o.make('Tasks', 'key');
  expect(o.make('Tasks', 'key')).toEqual(first);
  expect(o.names()).toEqual(['Tasks']);
  expect(() => o.make('Tasks', 'other key')).toThrow('already a table');
  expect(() => o.make('Plans', 'key')).toThrow('different request');
});
it('a key opens nothing: without the right a repeat is refused too', () => {
  const o = office();
  o.make('Tasks', 'key');
  expect(() => o.make('Tasks', 'key', o.user())).toThrow('does not exist');
});
it('the entry in the audit log is still saved with the table', () => {
  const o = office();
  const done: string[] = [];
  savedTogether({ save: () => { done.push('saved'); }, committed: () => { done.push('committed'); } }, () => o.make('Tasks', 'key'));
  expect(done).toEqual(['saved', 'committed']);
});
