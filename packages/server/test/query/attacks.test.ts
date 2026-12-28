import { describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { Eyes } from '../../src/data/query/eyes.ts';
import { readRecord } from '../../src/data/query/read.ts';
import type { QueryInput } from '../../src/data/query/plan.ts';
import { c, options, p, t, tables, users, where } from '../records/fixture.ts';
import { look, notSecret, person, world, unknownField } from './fixture.ts';

const { projects, tasks, contracts } = tables;
type Rec = Id<'record'>;
type Filter = NonNullable<QueryInput['filter']>;
const one = (field: string, operator: string, value?: unknown): Filter => ({ match: 'all', items: [{ field, operator, ...(value === undefined ? {} : { value }) }] }) as Filter;
const asc = (field: string) => [{ field, direction: 'asc' as const }];

describe('a hidden field', () => {
  const poor = person({ fields: { [p.budget]: 'hidden' } });
  const rich = person();
  const start = () => { const w = world(); w.create(projects, { [p.name]: 'A', [p.budget]: 9 }, { [p.name]: 'B', [p.budget]: 1 }); return w; };

  it('answers in filter, sort and fields like one that does not exist', async () => {
    const w = start();
    for (const ask of [(field: string) => ({ filter: one(field, 'gt', 5) }), (field: string) => ({ filter: { match: 'any' as const, items: [one(field, 'isEmpty')] } }), (field: string) => ({ sort: asc(field) }), (field: string) => ({ fields: [field] })]) {
      const unknown = await w.refused(poor, projects, ask('nothing like it'));
      expect(unknown).toEqual(unknownField);
      for (const field of [p.budget, 'budget']) expect(await w.refused(poor, projects, ask(field))).toEqual(unknown);
      // Also the kind of mistake must not differ.
      expect(await w.refused(poor, projects, { filter: one('budget', 'contains', 'x') })).toEqual(await w.refused(poor, projects, { filter: one('nothing', 'contains', 'x') }));
    }
  });
  it('is not in the answer and not found by the search', async () => {
    const w = start();
    w.update(projects, (await w.query(rich, projects)).records[0]?.id as Rec, { [p.budget]: 777 });
    const { records } = await w.query(poor, projects, { namesInAnswer: true });
    expect(records.map((record) => 'budget' in record.fields)).toEqual([false, false]);
    expect(await w.names(rich, projects, { search: '777' })).toEqual(['A']);
    expect(await w.names(poor, projects, { search: '777' })).toEqual([]);
    expect(readRecord(w.reads, poor, projects, records[0]?.id as Rec).fields).not.toHaveProperty(p.budget);
  });
  it('that a page only sorts by itself is hidden for the person', async () => {
    const w = start();
    const page = person({ fields: { [p.budget]: 'hidden' }, doorFields: [p.budget] });
    expect(await w.refused(page, projects, { sort: asc('budget') })).toEqual(unknownField);
    expect(await w.refused(page, projects, { filter: one(p.budget, 'gt', 5) })).toEqual(unknownField);
    expect((await w.query(page, projects)).records[0]?.fields).not.toHaveProperty(p.budget);
  });
  it('in a shared view: the view is refused, whichever part reads it', async () => {
    const w = start();
    const refused = ['notAllowed', 'This view needs a field you cannot see', 'viewId'];
    const parts = [
      { filter: where(p.budget, 'is', '9') }, { sort: [{ fieldId: p.budget, direction: 'asc' as const }] }, { group: [{ fieldId: p.budget, direction: 'asc' as const }] },
      { color: { by: 'conditions' as const, rules: [{ filter: where(p.budget, 'is', '9'), color: 'red' }] } },
    ];
    for (const part of parts) {
      const viewId = w.view(projects, part);
      expect(await w.refused(poor, projects, { viewId })).toEqual(refused);
      expect(await w.refused(poor, projects, { viewId, filter: one('name', 'is', 'A'), sort: asc('name'), fields: ['name'] })).toEqual(refused);
      expect(await w.refused(rich, projects, { viewId })).toBe('answered');
    }
    // A column alone is no reason. It is just not there.
    const columns = w.view(projects, { fields: [{ fieldId: p.budget, hidden: false }, { fieldId: p.name, hidden: false }] });
    expect(Object.keys((await w.query(poor, projects, { viewId: columns })).records[0]?.fields ?? {})).not.toContain(p.budget);
  });
  it('works in a shared view that may reveal it, but not in an own view and not through a page', async () => {
    const w = start();
    const config = { mayReveal: true, sort: [{ fieldId: p.budget, direction: 'asc' as const }] };
    const viewId = w.view(projects, config);
    expect(await w.names(poor, projects, { viewId })).toEqual(['B', 'A']);
    expect((await w.query(poor, projects, { viewId })).records[0]?.fields).not.toHaveProperty(p.budget);
    expect(await w.refused(poor, projects, { viewId, sort: asc('budget') })).toEqual(unknownField);
    expect(await w.refused(poor, projects, { viewId: w.view(projects, config, users.ada) })).toEqual(['notAllowed', 'This view needs a field you cannot see', 'viewId']);
    expect(await w.refused(person({ fields: { [p.budget]: 'hidden' }, doorFields: [] }), projects, { viewId })).toEqual(['notFound', 'This view does not exist', 'viewId']);
  });
});

describe('a hidden record', () => {
  const start = () => {
    const w = world();
    const [dig = 'recX', hidden = 'recX', paint = 'recX'] = w.create(tasks, { [t.title]: 'Dig' }, { [t.title]: 'secret work' }, { [t.title]: 'Paint' });
    const [house = 'recX', secret = 'recX', shed = 'recX'] = w.create(projects, { [p.name]: 'House', [p.tasks]: [hidden, paint] }, { [p.name]: 'secret villa', [p.status]: options.done }, { [p.name]: 'Shed', [p.tasks]: [dig] });
    const [deal = 'recX'] = w.create(contracts, { [c.title]: 'Deal', [c.project]: [house] });
    w.update(tasks, paint, { [t.mentions]: [secret, shed] });
    w.update(tasks, hidden, { [t.mentions]: [shed] });
    return { w, dig, hidden, paint, house, secret, shed, deal };
  };
  const ben = person({ userId: users.ben, rows: notSecret });

  it('does not come up in any query, also not when the question is turned round', async () => {
    const { w } = start();
    for (const input of [{}, { search: 'villa' }, { search: 'done' }, { filter: one('name', 'contains', 'secret') }, { filter: one('name', 'doesNotContain', 'x') }, { filter: one('status', 'is', options.done) }, { filter: { match: 'any' as const, items: [] } }, { sort: asc('status') }]) {
      expect((await w.names(ben, projects, input)).filter((name) => String(name).includes('secret'))).toEqual([]);
    }
    expect((await w.names(ben, projects)).length).toBe(2);
  });
  it('is judged by full values: a rule on links the person does not see still counts', async () => {
    const { w } = start();
    // Only projects that have a secret task. Ben sees neither the task nor its name.
    const strange = person({ rows: { ...notSecret, [projects]: [where(p.tasks, 'contains', 'secret')] } });
    expect(await w.names(strange, projects)).toEqual(['House']);
    const door = person({ doors: { [projects]: where(p.tasks, 'contains', 'secret') }, links: { [tasks]: null } });
    expect(await w.names(door, projects)).toEqual(['House']);
    expect((await w.query(door, projects)).records[0]?.fields[p.tasks]).toBeNull();
  });
  it('is not in links and lookups of the answer, also not two steps away', async () => {
    const { w, paint, shed, house } = start();
    const { records: [seen] } = await w.query(ben, projects, { filter: one('name', 'is', 'House') });
    expect(seen?.fields[p.tasks]).toEqual([{ id: paint, name: 'Paint' }]);
    expect(seen?.fields[look.taskTitles]).toEqual([{ linkedRecordId: paint, value: 'Paint' }]);
    expect(seen?.fields[look.taskMentions]).toEqual([{ linkedRecordId: paint, value: [{ id: shed, name: 'Shed' }] }]);
    const { records: [deal] } = await w.query(ben, contracts);
    expect(deal?.fields[look.projectTitles]).toEqual([{ linkedRecordId: house, value: ['Paint'] }]);
    const { records: [full] } = await w.query(person(), contracts);
    expect(full?.fields[look.projectTitles]).toEqual([{ linkedRecordId: house, value: ['secret work', 'Paint'] }]);
    // Stored once for everyone (decision 002).
    expect(seen?.fields[p.count]).toBe(2);
  });
  it('leaves no trace when nothing but hidden records is linked', async () => {
    const { w, house, paint, hidden } = start();
    w.update(projects, house, { [p.tasks]: [hidden] });
    w.update(tasks, hidden, { [t.mentions]: [] });
    const [seen] = (await w.query(ben, projects, { filter: one('tasks', 'isEmpty') })).records;
    expect(seen?.id).toBe(house);
    expect([p.tasks, look.taskTitles, look.taskMentions].map((id) => seen?.fields[id])).toEqual([null, null, null]);
    expect((await w.query(ben, contracts)).records[0]?.fields[look.projectTitles]).toBeNull();
    expect(readRecord(w.reads, ben, tasks, paint).fields[t.project]).toBeNull();
  });
  it('is not found through filters on links and lookups', async () => {
    const { w, hidden, secret } = start();
    for (const filter of [
      one('tasks', 'contains', 'secret'), one('tasks', 'hasAnyOf', [hidden]), one('taskTitles', 'contains', 'secret'), one('taskTitles', 'is', 'secret work'),
      one('taskMentions', 'hasAnyOf', [secret]), one('taskMentions', 'contains', 'villa'),
    ]) {
      expect(await w.names(person(), projects, { filter }), JSON.stringify(filter)).toEqual(['House']);
      expect(await w.names(ben, projects, { filter }), JSON.stringify(filter)).toEqual([]);
    }
    expect(await w.names(ben, projects, { filter: one('tasks', 'doesNotContain', 'secret') })).toEqual(['House', 'Shed']);
    expect(await w.names(ben, projects, { filter: one('tasks', 'isExactly', [(await w.query(ben, tasks, { search: 'paint' })).records[0]?.id]) })).toEqual(['House']);
    expect(await w.names(person(), contracts, { filter: one('projectTitles', 'contains', 'secret') })).toEqual(['Deal']);
    expect(await w.names(ben, contracts, { filter: one('projectTitles', 'contains', 'secret') })).toEqual([]);
    expect(await w.names(ben, projects, { viewId: w.view(projects, { filter: where(p.tasks, 'contains', 'secret') }) })).toEqual([]);
  });
  it('is not found through search or sort on links and lookups', async () => {
    const { w } = start();
    expect(await w.names(person(), projects, { search: 'secret work' })).toEqual(['House']);
    expect(await w.names(ben, projects, { search: 'secret' })).toEqual([]);
    expect(await w.names(ben, contracts, { search: 'secret' })).toEqual([]);
    // "secret work, Paint" would come after "Dig" in any case, so the shed gets a task between the two.
    w.create(tasks, { [t.title]: 'aaa secret' });
    const [last = 'recX'] = w.create(projects, { [p.name]: 'Barn', [p.tasks]: [(await w.query(person(), tasks, { search: 'aaa' })).records[0]?.id, ...w.create(tasks, { [t.title]: 'Zebra' })] });
    expect(last).not.toBe('recX');
    for (const field of ['tasks', 'taskTitles']) {
      expect(await w.names(ben, projects, { sort: asc(field) }), field).toEqual(['Shed', 'House', 'Barn']);
      expect((await w.names(person(), projects, { sort: asc(field) })).filter((name) => name !== 'secret villa'), field).toEqual(['Barn', 'Shed', 'House']);
    }
  });
});

describe('names of linked records', () => {
  it('are empty where the primary field is hidden, and neither filter, search nor sort tells them', async () => {
    const w = world();
    const [zoo = 'recX', ant = 'recX'] = w.create(tasks, { [t.title]: 'Zoo' }, { [t.title]: 'Ant' });
    w.create(projects, { [p.name]: 'First', [p.tasks]: [zoo] }, { [p.name]: 'Second', [p.tasks]: [ant] });
    const nameless = person({ fields: { [look.taskTitles]: 'hidden' }, links: { [tasks]: { recordFilters: null, nameReadable: false } } });
    expect((await w.query(nameless, projects)).records[0]?.fields[p.tasks]).toEqual([{ id: zoo, name: '' }]);
    expect(await w.names(nameless, projects, { filter: one('tasks', 'contains', 'Zoo') })).toEqual([]);
    expect(await w.names(nameless, projects, { search: 'zoo' })).toEqual([]);
    expect(await w.names(nameless, projects, { sort: asc('tasks') })).toEqual(['First', 'Second']);
    expect(await w.names(person(), projects, { sort: asc('tasks') })).toEqual(['Second', 'First']);
    expect(await w.names(nameless, projects, { filter: one('tasks', 'hasAnyOf', [ant]) })).toEqual(['Second']);
  });
  it('of hidden records are empty, whoever asks for them', () => {
    const w = world();
    const [secret = 'recX', open = 'recX'] = w.create(projects, { [p.name]: 'secret villa' }, { [p.name]: 'Open' });
    w.store.read(projects, (stage) => {
      const { linkName } = new Eyes(stage, person({ rows: notSecret })).context;
      expect([secret, open, 'recAAAAAAAAAAAAAA' as Rec].map(linkName)).toEqual(['', 'Open', '']);
    });
  });
  it('are empty where a field that only shows other names was to be the name, also in a circle', async () => {
    const w = world();
    const [secret = 'recX', a = 'recX', b = 'recX'] = [...w.create(projects, { [p.name]: 'secret villa' }), ...w.create(tasks, { [t.title]: 'A' }, { [t.title]: 'B' })];
    w.update(tasks, a, { [t.blocks]: [b], [t.blockedBy]: [b], [t.mentions]: [secret] });
    // Saving refuses this today.
    for (const field of [t.mentions, t.blocks]) {
      w.db.prepare('UPDATE tables SET primary_field_id = ? WHERE id = ?').run(field, tasks);
      w.store.memory.schemaChanged(w.commits[0]?.baseId ?? 'appX');
      expect((await w.query(person(), tasks, { sort: asc('blocks') })).records.map((record) => [record.id, record.fields[t.blocks]]).sort()).toEqual([[a, [{ id: b, name: '' }]], [b, [{ id: a, name: '' }]]].sort());
    }
  });
});
