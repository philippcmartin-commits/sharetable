import { describe, expect, it } from 'vitest';
import { createRecords, updateRecords } from '../../src/data/records/write.ts';
import { c, everything, fromDatabase, gate, lastSeq, p, refusal, t, tables, users, where, world } from './fixture.ts';
import type { World } from './fixture.ts';

const { projects, tasks, contracts } = tables;
type Rec = `rec${string}`;

/** Ben sees no record whose name or title contains "secret". */
const ben = gate({ userId: users.ben, rows: { [projects]: [where(p.name, 'doesNotContain', 'secret')], [tasks]: [where(t.title, 'doesNotContain', 'secret')], [contracts]: [where(c.title, 'doesNotContain', 'secret')] } });
const save = (w: World, tableId: `tbl${string}`, id: Rec, fields: Record<string, unknown>, convertText = false) => updateRecords(w.store, ben, { tableId, convertText, records: [{ id, fields }] });

describe('linked records the person cannot see', () => {
  const start = () => {
    const w = world();
    const [a = 'recX', hidden = 'recX', b = 'recX', other = 'recX', far = 'recX'] = w.create(tasks, { [t.title]: 'A' }, { [t.title]: 'secret 1' }, { [t.title]: 'B' }, { [t.title]: 'C' }, { [t.title]: 'secret 2' });
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House', [p.tasks]: [a, hidden, b] });
    return { w, a, hidden, b, other, far, house };
  };
  it('stay in their place when the cell is saved, cleared or saved unchanged', () => {
    const { w, a, hidden, b, other, house } = start();
    const before = lastSeq(w.db);
    save(w, projects, house, { [p.tasks]: [a, b] });
    expect(lastSeq(w.db)).toBe(before);
    save(w, projects, house, { [p.tasks]: [other, a] });
    expect(w.cell(projects, house, p.tasks)).toEqual([other, a, hidden]);
    expect(w.cell(tasks, b, t.project)).toBeNull();
    save(w, projects, house, { [p.tasks]: null });
    expect(w.cell(projects, house, p.tasks)).toEqual([hidden]);
    expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
  });
  it('answer like missing ones, linked already or not, by ID and by name', () => {
    const { w, a, hidden, far, house } = start();
    const error = (value: unknown, convertText = false): unknown => { try { save(w, projects, house, { [p.tasks]: value }, convertText); return 'saved'; } catch (thrown) { return { ...(thrown as object), message: (thrown as Error).message }; } };
    const missing = error([a, 'recAAAAAAAAAAAAAA']);
    expect(missing).toMatchObject({ code: 'notFound', path: ['records', 0, 'fields', p.tasks] });
    for (const id of [hidden, far]) { expect(error([a, id])).toEqual(missing); expect(error([a, id], true)).toEqual(missing); }
    expect(error('secret 2', true)).toEqual(error('nothing like it', true));
    expect(error('C', true)).toBe('saved');
  });
  it('make a field for one link "already used", from both sides, also when creating', () => {
    const w = world();
    const [house = 'recX', secret = 'recX'] = w.create(projects, { [p.name]: 'House' }, { [p.name]: 'secret' });
    const [task = 'recX', free = 'recX'] = w.create(tasks, { [t.title]: 'A', [t.project]: [secret] }, { [t.title]: 'B' });
    const state = everything(w.store.memory);
    expect(() => save(w, tasks, task, { [t.project]: [house] })).toThrow(refusal('conflict', 'records', 0, 'fields', t.project) as Error);
    expect(() => save(w, projects, house, { [p.tasks]: [free, task] })).toThrow(refusal('conflict', 'records', 0, 'fields', p.tasks) as Error);
    expect(() => createRecords(w.store, ben, { tableId: projects, records: [{ fields: { [p.name]: 'New', [p.tasks]: [task] } }] })).toThrow('This field is already used');
    save(w, tasks, task, { [t.project]: null });
    expect(everything(w.store.memory)).toEqual(state);
    save(w, projects, house, { [p.tasks]: [free] });
    expect(w.cell(tasks, free, t.project)).toEqual([house]);
  });
  it('of a table that shows no links at all stay, and nothing can be linked', () => {
    const { w, a, hidden, b, other, house } = start();
    const nobody = gate({ userId: users.ben, links: { [tasks]: null } });
    const write = (value: unknown) => updateRecords(w.store, nobody, { tableId: projects, records: [{ id: house, fields: { [p.tasks]: value } }] });
    write([]);
    expect(w.cell(projects, house, p.tasks)).toEqual([a, hidden, b]);
    expect(() => write([other])).toThrow(refusal('notFound') as Error);
  });
  it('are not found by name when the names are hidden', () => {
    const { w, house, other } = start();
    const nameless = gate({ links: { [tasks]: { recordFilters: null, nameReadable: false } } });
    const write = (value: unknown) => updateRecords(w.store, nameless, { tableId: projects, convertText: true, records: [{ id: house, fields: { [p.tasks]: value } }] });
    expect(() => write('C')).toThrow(refusal('invalidValue') as Error);
    write(other);
    expect(w.cell(projects, house, p.tasks)).toEqual([other]);
  });
});

describe('records the person cannot see', () => {
  it('are not found when changing them, and nothing of the request is saved', () => {
    const w = world();
    const [house = 'recX', secret = 'recX'] = w.create(projects, { [p.name]: 'House' }, { [p.name]: 'secret' });
    const change = (id: Rec) => () => updateRecords(w.store, ben, { tableId: projects, records: [{ id: house, fields: { [p.budget]: 1 } }, { id, fields: { [p.budget]: 1 } }] });
    expect(change(secret)).toThrow(refusal('notFound', 'records', 1, 'id') as Error);
    expect(change('recAAAAAAAAAAAAAA')).toThrow(refusal('notFound', 'records', 1, 'id') as Error);
    expect(w.cell(projects, house, p.budget)).toBeNull();
  });
  it('cannot be created, judged after the recalculation', () => {
    const w = world();
    const [secret = 'recX', house = 'recX'] = w.create(projects, { [p.name]: 'secret' }, { [p.name]: 'House' });
    const byLabel = gate({ userId: users.ben, rows: { [tasks]: [where(t.label, 'contains', '@ House')] }, links: { [projects]: { recordFilters: null, nameReadable: true } } });
    const make = (project: Rec) => () => createRecords(w.store, byLabel, { tableId: tasks, records: [{ fields: { [t.project]: [house] } }, { fields: { [t.project]: [project] } }] });
    expect(make(secret)).toThrow(refusal('notAllowed', 'records', 1) as Error);
    expect(w.cell(projects, house, p.tasks)).toBeNull();
    expect(make(house)().records).toHaveLength(2);
  });
  it('can come out of an update, because work is handed over', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House' });
    save(w, projects, house, { [p.name]: 'secret now' });
    expect(w.cell(projects, house, p.name)).toBe('secret now');
    expect(() => save(w, projects, house, { [p.name]: 'back' })).toThrow(refusal('notFound') as Error);
  });
  it('are judged by the door too, while a form by link may create what nobody there can see', () => {
    const w = world();
    const page = gate({ doors: { [projects]: where(p.name, 'is', 'Shown') } });
    const make = (who: ReturnType<typeof gate>, name: string) => () => createRecords(w.store, who, { tableId: projects, formId: 'viwForm', records: [{ fields: { [p.name]: name } }] });
    expect(make(page, 'Other')).toThrow(refusal('notAllowed', 'records', 0) as Error);
    make(page, 'Shown')();
    const form = gate({ userId: null, actor: { kind: 'formLink', formLinkId: 'flnX', formId: 'viwForm' }, permissions: { [projects]: ['record.create'] }, rows: { [projects]: [] }, cause: { userId: null, via: 'form' } });
    make(form, 'Sent')();
    expect(w.commits.at(-1)?.events[0]).toMatchObject({ kind: 'recordCreated', subject: { formId: 'viwForm' }, cause: { via: 'form' } });
  });
});
