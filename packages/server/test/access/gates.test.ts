import { expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { createGate, createGates } from '../../src/access/gate.ts';
import type { Gate } from '../../src/data/gate.ts';
import { randomWorld } from './randomWorld.ts';
import { createWorld, is, signedIn } from './world.ts';

it('gates that share what they read say the same about everyone as gates of their own', () => {
  for (let seed = 1; seed <= 60; seed += 1) {
    const { world, one, users } = randomWorld(seed);
    const say = (gate: Gate) => ({ table: gate.table(one.staff.id), links: gate.asLinks(one.staff.id), groups: gate.usersInMyGroups, names: users.map((id) => gate.mayName(id, one.app.id)), who: gate.userId });
    const gateFor = createGates(world.store, { via: 'base' }, 'app');
    // One after the other and then all again, so an answer about one person would show up at another.
    const shared = users.map((user) => gateFor(signedIn(user)));
    for (const _ of [1, 2]) users.forEach((user, index) => { expect(say(shared[index]!), `seed ${seed}`).toEqual(say(createGate(world.store, signedIn(user), { via: 'base' }, 'app'))); });
  }
});
it('the rules of a table are read once for everybody, and anew for the next gates', () => {
  const w = createWorld();
  const table = w.table(w.base(w.workspace()));
  const people = Array.from({ length: 30 }, () => w.user());
  const field = w.field(table);
  for (const id of people) { w.grant(id, table, 'editor'); w.recordRule(id, table, is(field, id)); }
  let reads = 0;
  const store = new Proxy(w.store, { get(target, key) { const value = Reflect.get(target, key) as unknown; return typeof value === 'function' ? (...given: unknown[]) => { if (key === 'recordRulesOf') reads += 1; return (value as (...all: unknown[]) => unknown).apply(target, given); } : value; } });
  const look = (ids: Id<'user'>[]) => { const gateFor = createGates(store, { via: 'base' }, 'app'); return ids.map((id) => gateFor(signedIn(id)).table(table.id).recordFilters); };
  expect(look(people)).toEqual(people.map((id) => [is(field, id)]));
  expect(reads).toBe(1);
  w.run('UPDATE record_rules SET records = ? WHERE principal_id = ?', JSON.stringify('none'), people[0]!);
  expect(look(people.slice(0, 1))).not.toEqual([[is(field, people[0])]]);
  expect(reads).toBe(2);
});
