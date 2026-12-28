import { newId } from '@sharetable/shared';
import type { Actor, Id } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { peopleInBase } from '../../src/access/people.ts';
import { createAccessStore } from '../../src/data/access/store.ts';
import { createRecords, updateRecords } from '../../src/data/records/write.ts';
import { createBase } from '../../src/data/structure/index.ts';
import { input, workshop } from '../structure/workshop.ts';
import type { Workshop } from '../structure/workshop.ts';
import { signedIn } from './world.ts';

/** A base with people who work in it, and others who don't. */
function setUp() {
  const w = workshop();
  const { id: table, fieldIds: [title, person, team] } = w.table('Tasks', input('Title', 'text'), input('Person', 'singleUser'), input('Team', 'multiUser')) as unknown as { id: Id<'table'>; fieldIds: [Id<'field'>, Id<'field'>, Id<'field'>] };
  const named = (name: string): Id<'user'> => { const id = w.user(); w.run('UPDATE users SET name = ?, email = ? WHERE id = ?', name, `${name.toLowerCase().replace(' ', '.')}@example.com`, id); return id; };
  const [ada, ben, boss, client] = [named('Ada'), named('Ben'), named('Zoe Boss'), named('Cleo')];
  w.grant(ada, w.base, 'editor');
  w.grant(ben, { level: 'table', id: table }, 'viewer');
  const portal = w.interfaceIn(w.base);
  w.grant(client, portal, 'editor');
  const write = (who: Id<'user'> | Actor, value: unknown, convertText = true, field = person): unknown => {
    try { const { records } = createRecords(w.store, w.as(who).gate, { tableId: table, records: [{ fields: { [field]: value } }], convertText }); return w.cell(table, records[0]!.id, field); } catch (error) { return (error as Error).message; }
  };
  return { w, table, title, person, team, named, ada, ben, boss, client, write };
}
const anotherBase = (w: Workshop) => createBase(w.context, w.as(), w.ws.id, { name: 'Other', timeZone: 'UTC' });
const NOBODY = 'No single person has this name or address';
const MISSING = 'This person does not exist';

describe('people who can be named', () => {
  it('are the same as those who can be chosen', () => {
    const { w, ada, ben, boss, client } = setUp();
    const suspended = w.user('suspended');
    w.grant(suspended, w.base, 'editor');
    const everybody = [w.owner, ada, ben, boss, client, suspended];
    for (const who of [w.owner, ada, ben]) {
      const { gate } = w.as(who);
      const chosen = peopleInBase(createAccessStore(w.db), signedIn(who), w.base.id).users.map((user) => user.id);
      expect(everybody.filter((id) => gate.mayName(id, w.base.id)).sort()).toEqual([...chosen].sort());
    }
    expect(everybody.filter((id) => w.as(ada).gate.mayName(id, w.base.id))).toEqual([w.owner, ada, ben]);
    expect(everybody.filter((id) => w.as(client).gate.mayName(id, w.base.id))).toEqual([client]);
  });
  it('are nobody in another base, except oneself', () => {
    const { w, ada, ben } = setUp();
    const other = anotherBase(w);
    expect([ada, ben].map((id) => w.as(ada).gate.mayName(id, other.id))).toEqual([true, false]);
  });
  it('are all for automations and imports', () => {
    const { w, boss } = setUp();
    const automation: Actor = { kind: 'automation', automationId: newId('automation'), runId: newId('run'), baseId: w.base.id, startedBy: null, depth: 0 };
    for (const actor of [automation, { kind: 'system', reason: 'import' } as const]) {
      const { gate } = w.as(actor);
      expect([gate.mayName(boss, w.base.id), gate.mayName(w.user('suspended'), w.base.id), gate.mayName(w.user('removed'), w.base.id), gate.mayName(newId('user'), w.base.id)]).toEqual([true, true, false, false]);
    }
    expect(w.as(automation).gate.mayName(boss, anotherBase(w).id)).toBe(false);
  });
});

describe('writing people into a cell', () => {
  it('a hidden person answers like one that does not exist, by name, address and ID', () => {
    const { w, ada, ben, boss, write } = setUp();
    expect(['Zoe Boss', 'zoe.boss@example.com', 'Nobody', 'nobody@example.com'].map((text) => write(ada, text))).toEqual([NOBODY, NOBODY, NOBODY, NOBODY]);
    expect([boss, newId('user')].map((id) => write(ada, id, false))).toEqual([MISSING, MISSING]);
    expect(['ben', 'BEN@example.com', ben].map((text) => write(ada, text))).toEqual([ben, ben, ben]);
    expect([write(w.owner, 'Zoe Boss'), write(w.owner, boss, false)]).toEqual([boss, boss]);
  });
  it('a hidden person does not make a name ambiguous either', () => {
    const { w, ada, ben, named, write } = setUp();
    w.run("UPDATE users SET name = 'Ben' WHERE id = ?", named('Hidden'));
    w.run("UPDATE users SET name = 'ada@example.com' WHERE id = ?", named('Zack'));
    expect([write(ada, 'Ben'), write(ada, 'ada@example.com')]).toEqual([ben, ada]);
    expect(write(w.owner, 'Ben')).toBe(NOBODY);
  });
  it('whoever is in the cell already stays', () => {
    const { w, table, team, ada, ben, boss } = setUp();
    const id = w.add(table, { [team]: [boss] });
    const save = (people: Id<'user'>[]) => updateRecords(w.store, w.as(ada).gate, { tableId: table, records: [{ id, fields: { [team]: people } }] });
    save([boss, ben]);
    expect(w.cell(table, id, team)).toEqual([boss, ben]);
    save([ben]);
    expect(() => save([ben, boss])).toThrow(MISSING);
  });
  it('changing a text into people finds only those as well', () => {
    const { w, table, title, boss, ben } = setUp();
    const creator = w.user();
    w.grant(creator, w.base, 'creator');
    const field = w.field(table, input('Who', 'text')).id;
    const ids = ['Zoe Boss', boss, 'Ben', ben, newId('user')].map((text) => w.add(table, { [title]: 'x', [field]: text }));
    const { problems } = w.change(table, field, input('Who', 'singleUser'), false, w.as(creator));
    expect(ids.map((id) => w.cell(table, id, field))).toEqual([null, null, ben, ben, null]);
    expect(problems.map((one) => one.message)).toEqual([NOBODY, NOBODY, NOBODY]);
    const several = w.field(table, input('Several', 'text')).id;
    const [some, all] = [`${ben}, ${boss}`, `${ben}, Ben`].map((text) => w.add(table, { [several]: text })) as [Id<'record'>, Id<'record'>];
    w.change(table, several, input('Several', 'multiUser'), false, w.as(creator));
    expect([w.cell(table, some, several), w.cell(table, all, several)]).toEqual([null, [ben]]);
  });
});
