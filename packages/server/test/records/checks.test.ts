import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Gate } from '../../src/data/gate.ts';
import { createRecords, deleteRecords, restoreRecords, updateRecords, upsertRecords } from '../../src/data/records/write.ts';
import { eventsAfter, everything, fromDatabase, gate, lastSeq, options, p, refusal, rowsIn, t, tables, users, world } from './fixture.ts';
import type { World } from './fixture.ts';

const { projects, tasks } = tables;
const create = (w: World, who: Gate, fields: Record<string, unknown>, convertText = false) => createRecords(w.store, who, { tableId: projects, convertText, records: [{ fields: {} }, { fields }] });
const field = (id: string) => ['records', 1, 'fields', id] as const;

describe('checks before a write', () => {
  it('refuse every write of a reading access first, even for unknown tables', () => {
    const w = world();
    const reader = gate({ readOnly: true });
    for (const tableId of [projects, newId('table')]) {
      const calls = [
        () => createRecords(w.store, reader, { tableId, records: [{ fields: { [p.nr]: 1 } }] }), () => updateRecords(w.store, reader, { tableId, records: [] }),
        () => upsertRecords(w.store, reader, { tableId, matchBy: [], records: [] }), () => deleteRecords(w.store, reader, { tableId, ids: [] }), () => restoreRecords(w.store, reader, { tableId, ids: [] }),
      ];
      for (const call of calls) expect(call).toThrow(refusal('notAllowed') as Error);
    }
  });
  it('need the permission; a table out of reach looks like a missing one', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, {});
    const viewer = gate({ permissions: { [projects]: ['record.read'], [tasks]: [] } });
    expect(() => create(w, viewer, { nonsense: 1 })).toThrow(refusal('notAllowed') as Error);
    expect(() => updateRecords(w.store, viewer, { tableId: projects, records: [{ id: house, fields: {} }] })).toThrow(refusal('notAllowed') as Error);
    expect(() => deleteRecords(w.store, viewer, { tableId: projects, ids: [house] })).toThrow(refusal('notAllowed') as Error);
    const message = (tableId: `tbl${string}`) => { try { createRecords(w.store, viewer, { tableId, records: [] }); return ''; } catch (error) { return JSON.stringify([error, (error as Error).message]); } };
    expect(message(tasks)).toContain('notFound');
    expect(message(tasks)).toBe(message(newId('table')));
    const half = gate({ permissions: { [projects]: ['record.read', 'record.update'] } });
    expect(() => upsertRecords(w.store, half, { tableId: projects, matchBy: [p.name], records: [] })).toThrow(refusal('notAllowed') as Error);
  });
  it('treat a hidden field like a missing one, and a readable one as not allowed', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, {});
    const missing = newId('field');
    const who = gate({ fields: { [p.budget]: 'hidden', [p.name]: 'readOnly' } });
    for (const id of [p.budget, missing, t.title]) expect(() => create(w, who, { [id]: 'wrong type' })).toThrow(refusal('notFound', ...field(id)) as Error);
    expect(() => create(w, who, { [p.name]: 5 })).toThrow(refusal('notAllowed', ...field(p.name)) as Error);
    expect(() => updateRecords(w.store, who, { tableId: projects, records: [{ id: house, fields: { [p.budget]: 1 } }] })).toThrow(refusal('notFound', 'records', 0, 'fields', p.budget) as Error);
  });
  it('name the place and never the value', () => {
    const w = world();
    const wrong: [string, unknown, string][] = [
      [p.budget, 'geheim', 'invalidValue'], [p.status, newId('option'), 'invalidValue'], [p.count, 5, 'invalidValue'], [p.nr, 5, 'invalidValue'], [p.watchTime, '2026-12-25T00:00:00Z', 'invalidValue'],
      [p.owner, newId('user'), 'notFound'], [p.owner, users.gone, 'notFound'], [p.team, [users.ada, newId('user')], 'notFound'], [p.files, [newId('attachment')], 'notFound'], [p.tasks, [newId('record')], 'notFound'],
    ];
    const state = rowsIn(w.db);
    for (const [id, value, code] of wrong) {
      expect(() => create(w, w.all, { [id]: value })).toThrow(refusal(code, ...field(id)) as Error);
      try { create(w, w.all, { [id]: value }); } catch (error) { expect((error as Error).message).not.toContain(String([value].flat().at(-1))); }
    }
    expect(rowsIn(w.db)).toEqual(state);
  });
  it('let someone who left stay in a cell, but not be added', () => {
    const w = world();
    const [house = 'recX', garden = 'recX'] = w.create(projects, { [p.team]: [users.ben, users.ada] }, {});
    w.db.prepare("UPDATE users SET status = 'removed' WHERE id = ?").run(users.ben);
    w.update(projects, house, { [p.team]: [users.ben] });
    expect(w.cell(projects, house, p.team)).toEqual([users.ben]);
    expect(() => w.update(projects, garden, { [p.team]: [users.ben] })).toThrow(refusal('notFound') as Error);
  });
  it('accept a file only in the cell it was uploaded for', () => {
    const w = world();
    const [house = 'recX', garden = 'recX'] = w.create(projects, {}, {});
    const file = newId('attachment');
    w.db.prepare("INSERT INTO attachments (id, record_id, field_id, storage_name, filename, media_type, size, sha256, uploaded_at) VALUES (?, ?, ?, 's', 'Plan.pdf', 'application/pdf', 1, 'h', 't')").run(file, house, p.files);
    expect(() => w.update(projects, garden, { [p.files]: [file] })).toThrow(refusal('notFound') as Error);
    w.update(projects, house, { [p.files]: [file] });
    expect(w.cell(projects, house, p.files)).toEqual([file]);
  });
  it('refuse a record that is in the request twice', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, {});
    const twice = { id: house, fields: { [p.budget]: 1 } };
    expect(() => updateRecords(w.store, w.all, { tableId: projects, records: [twice, twice] })).toThrow(refusal('invalidRequest', 'records', 1, 'id') as Error);
  });
});

describe('converting text', () => {
  it('finds options, people and records by name', () => {
    const w = world();
    const [paint = 'recX', dig = 'recX'] = w.create(tasks, { [t.title]: 'Paint' }, { [t.title]: 'Dig' });
    const [, made] = create(w, w.all, { [p.status]: 'done', [p.team]: 'Ada, BEN@example.com', [p.tasks]: 'Dig, Paint', [p.budget]: '1,200.50' }, true).records;
    expect(w.get(projects, made?.id ?? 'recX')?.cells).toMatchObject({ [p.status]: options.done, [p.team]: [users.ada, users.ben], [p.tasks]: [dig, paint], [p.budget]: 1200.5 });
    expect(() => create(w, w.all, { [p.owner]: 'Gone' }, true)).toThrow(refusal('invalidValue', ...field(p.owner)) as Error);
    w.create(tasks, { [t.title]: 'Dig' });
    expect(() => create(w, w.all, { [p.tasks]: 'Dig' }, true), 'two have this name').toThrow(refusal('invalidValue') as Error);
  });
  it('adds missing options only for people who may change fields', () => {
    const w = world();
    const editor = gate({ permissions: { [projects]: ['record.read', 'record.create'] } });
    expect(() => create(w, editor, { [p.tags]: 'Open, New' }, true)).toThrow(refusal('invalidValue', ...field(p.tags)) as Error);
    const [, made] = create(w, w.all, { [p.tags]: 'New, Open, new, Later' }, true).records;
    const now = w.store.memory.schema(w.commits[0]?.baseId ?? 'appX')?.fields.get(p.tags);
    const names = now?.type === 'multiSelect' ? now.options.options.map((option) => option.name) : [];
    expect(names).toEqual(['Open', 'Done', 'New', 'Later']);
    expect(w.cell(projects, made?.id ?? 'recX', p.tags)).toHaveLength(3);
    expect(JSON.parse(String(w.db.prepare('SELECT options FROM fields WHERE id = ?').get(p.tags)?.['options']))).toEqual(now?.options);
    expect(w.commits.at(-1)?.schemaChanged).toBe(true);
    create(w, editor, { [p.tags]: 'later' }, true);
    expect(w.commits.at(-1)?.schemaChanged).toBe(false);
  });
  it('takes a new option back when the request fails later', () => {
    const w = world();
    const state = rowsIn(w.db);
    const records = [{ fields: { [p.status]: 'Brand new' } }, { fields: { [p.budget]: 'x' } }];
    expect(() => createRecords(w.store, w.all, { tableId: projects, convertText: true, records })).toThrow(refusal('invalidValue', ...field(p.budget)) as Error);
    expect(rowsIn(w.db)).toEqual(state);
    const schema = w.store.memory.schema(w.store.memory.baseOf(projects) ?? 'appX');
    expect(JSON.stringify([...schema?.fields.values() ?? []])).not.toContain('Brand new');
  });
});

describe('ifRevision', () => {
  const start = () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House', [p.budget]: 1 });
    w.update(projects, house, { [p.budget]: 2 });
    w.update(projects, house, { [p.status]: options.open });
    const save = (id: string, ifRevision: number) => () => updateRecords(w.store, w.all, { tableId: projects, records: [{ id: house, fields: { [id]: null }, ifRevision }] });
    return { w, house, save };
  };
  it('refuses only if a sent field changed after it', () => {
    const { save } = start();
    expect(save(p.budget, 1)).toThrow(refusal('conflict', 'records', 0) as Error);
    expect(save(p.budget, 2)().records[0]?.revision).toBe(4);
    expect(save(p.name, 1)().records[0]?.revision).toBe(5);
    expect(save(p.budget, 3)).toThrow(refusal('conflict') as Error);
  });
  it('counts links changed from the other side', () => {
    const { w, house, save } = start();
    w.create(tasks, { [t.project]: [house] });
    expect(save(p.tasks, 3)).toThrow(refusal('conflict') as Error);
  });
  it('refuses when nobody can know: history removed, or a number from the future', () => {
    const { w, save } = start();
    expect(save(p.name, 9)).toThrow(refusal('conflict') as Error);
    w.db.exec('DELETE FROM events WHERE revision < 3');
    expect(save(p.name, 1)).toThrow(refusal('conflict') as Error);
    expect(save(p.name, 2)().records[0]?.revision).toBe(4);
  });
});

it('a save that changes nothing leaves no trace', () => {
  const w = world();
  const [house = 'recX'] = w.create(projects, { [p.name]: 'House', [p.team]: [users.ada], [p.budget]: 0 });
  const [task = 'recX'] = w.create(tasks, { [t.project]: [house] });
  const state = [rowsIn(w.db), everything(w.store.memory)];
  const { length } = w.commits;
  w.clock.ms += 1000;
  const answer = updateRecords(w.store, w.all, { tableId: projects, records: [{ id: house, fields: { [p.name]: 'House', [p.team]: [users.ada, users.ada], [p.budget]: 0, [p.tasks]: [task], [p.status]: null } }] });
  expect(answer.records).toEqual([{ id: house, revision: 2 }]);
  expect([rowsIn(w.db), everything(w.store.memory)]).toEqual(state);
  expect(w.commits).toHaveLength(length);
  const before = lastSeq(w.db);
  updateRecords(w.store, w.all, { tableId: projects, records: [{ id: house, fields: { [p.budget]: 7, [p.name]: 'House' } }] });
  expect(Object.keys(eventsAfter(w.db, before)[0]?.changes ?? {}).sort()).toEqual([p.budget, p.modified].sort());
  expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
});
