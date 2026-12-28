import { describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { readRecord } from '../../src/data/query/read.ts';
import { c, options, p, refusal, t, tables, users, where } from '../records/fixture.ts';
import { look, person, world } from './fixture.ts';

const { projects, tasks, contracts } = tables;
type Rec = Id<'record'>;
const all = person({ permissions: { [projects]: ['record.read', 'export'] } });

describe('a query', () => {
  it('filters by name or ID, sorts, and answers in the order of numbers without a sort', async () => {
    const w = world();
    w.create(projects, { [p.name]: 'Roof', [p.budget]: 5 }, { [p.name]: 'attic', [p.budget]: 9 }, { [p.name]: 'Door 10', [p.status]: options.done }, { [p.name]: 'Door 9', [p.budget]: 5 });
    expect(await w.names(all, projects)).toEqual(['Roof', 'attic', 'Door 10', 'Door 9']);
    expect(await w.names(all, projects, { sort: [{ field: 'name', direction: 'asc' }] })).toEqual(['attic', 'Door 9', 'Door 10', 'Roof']);
    expect(await w.names(all, projects, { sort: [{ field: p.budget, direction: 'desc' }, { field: 'name', direction: 'asc' }] })).toEqual(['attic', 'Door 9', 'Roof', 'Door 10']);
    const cheap = { match: 'any', items: [{ field: 'budget', operator: 'lt', value: 6 }, { match: 'all', items: [{ field: p.status, operator: 'is', value: options.done }] }] } as const;
    expect(await w.names(all, projects, { filter: cheap as never })).toEqual(['Roof', 'Door 10', 'Door 9']);
    expect(await w.names(all, projects, { filter: { match: 'all', items: [{ field: 'owner', operator: 'is', value: { actor: 'currentUser' } }] } })).toEqual([]);
  });
  it('answers with the asked fields, values as the API shows them, IDs or names as keys', async () => {
    const w = world();
    const [task = 'recX'] = w.create(tasks, { [t.title]: 'Dig' });
    const [id = 'recX'] = w.create(projects, { [p.name]: 'Roof', [p.status]: options.open, [p.owner]: users.ben, [p.tasks]: [task] });
    const { records: [record], cursor } = await w.query(all, projects, { fields: ['status', p.owner, 'tasks', 'taskTitles', 'budget', 'count', 'status'], namesInAnswer: true });
    expect(record).toEqual({
      id, number: 1, revision: 1, createdAt: '2026-12-25T10:00:00.000Z', fields: {
        status: { id: options.open, name: 'Open', color: 'blue' }, owner: { id: users.ben, name: 'Ben' }, tasks: [{ id: task, name: 'Dig' }],
        taskTitles: [{ linkedRecordId: task, value: 'Dig' }], budget: null, count: 1,
      },
    });
    expect(cursor).toBeNull();
    expect(Object.keys((await w.query(all, projects)).records[0]?.fields ?? {}).sort()).toEqual([...Object.values(p), look.taskTitles, look.taskMentions].sort());
    expect(readRecord(w.reads, all, projects, id).fields[p.name]).toBe('Roof');
  });
  it('gives files the address of the field that shows them', async () => {
    const w = world();
    const [id = 'recX'] = w.create(projects, { [p.name]: 'Roof' });
    w.db.prepare("INSERT INTO attachments (id, record_id, field_id, storage_name, filename, media_type, size, sha256, uploaded_at) VALUES ('attAAAAAAAAAAAAAA', ?, ?, 's', 'plan.pdf', 'application/pdf', 7, 'h', 't')").run(id, p.files);
    w.update(projects, id, { [p.files]: ['attAAAAAAAAAAAAAA'] });
    expect(readRecord(w.reads, all, projects, id).fields[p.files]).toEqual([{
      id: 'attAAAAAAAAAAAAAA', filename: 'plan.pdf', type: 'application/pdf', size: 7,
      url: expect.stringMatching(new RegExp(`^/api/v1/bases/app\\w+/tables/${projects}/records/${id}/fields/${p.files}/attachments/attAAAAAAAAAAAAAA$`)),
    }]);
  });
  it('searches in the fields of the answer, whatever their type', async () => {
    const w = world();
    const [task = 'recX'] = w.create(tasks, { [t.title]: 'Paint it' });
    w.create(projects, { [p.name]: 'Roof', [p.budget]: 1234, [p.status]: options.done }, { [p.name]: 'Attic', [p.tasks]: [task] });
    expect(await w.names(all, projects, { search: ' ROOF ' })).toEqual(['Roof']);
    expect(await w.names(all, projects, { search: '1234.0' })).toEqual(['Roof']);
    expect(await w.names(all, projects, { search: 'done' })).toEqual(['Roof']);
    expect(await w.names(all, projects, { search: 'paint' })).toEqual(['Attic']);
    expect((await w.query(all, projects, { search: 'paint', fields: ['name', 'budget'] })).records).toEqual([]);
    expect(await w.names(all, projects, { search: '  ' })).toEqual(['Roof', 'Attic']);
  });
  it('refuses unknown fields, conditions a field does not have and names that two fields share', async () => {
    const w = world();
    w.create(projects, { [p.name]: 'Roof' });
    const unknown = ['notFound', 'This field does not exist'];
    expect(await w.refused(all, projects, { sort: [{ field: 'Name', direction: 'asc' }] })).toEqual([...unknown, 'sort', 0, 'field']);
    expect(await w.refused(all, projects, { fields: ['name', 'fldAAAAAAAAAAAAAA'] })).toEqual([...unknown, 'fields', 1]);
    expect(await w.refused(all, projects, { filter: { match: 'all', items: [{ match: 'any', items: [{ field: t.title, operator: 'isEmpty' }] }] } })).toEqual([...unknown, 'filter', 'items', 0, 'items', 0, 'field']);
    expect(await w.refused(all, projects, { filter: { match: 'all', items: [{ field: 'budget', operator: 'contains', value: '1' }] } })).toEqual(['invalidRequest', 'This field has no such condition', 'filter', 'items', 0]);
    expect(await w.refused(all, projects, { filter: { match: 'all', items: [{ field: 'taskTitles', operator: 'isWithin', value: { mode: 'thisWeek', timeZone: 'UTC' } }] } })).toEqual(['invalidRequest', 'This field has no such condition', 'filter', 'items', 0]);
    expect(await w.refused(all, projects, { filter: { match: 'all', items: [{ field: 'created', operator: 'gt', value: '2026-01-01' }] } })).toEqual(['invalidRequest', 'A date with a time zone is needed', 'filter', 'items', 0]);
    w.db.exec('DROP INDEX fields_name');
    w.db.prepare("UPDATE fields SET name = 'budget' WHERE id = ?").run(p.owner);
    w.db.prepare('UPDATE fields SET name = ? WHERE id = ?').run(p.name, p.team);
    w.store.memory.schemaChanged(w.commits[0]?.baseId ?? 'appX');
    expect(await w.refused(all, projects, { fields: ['budget'] })).toEqual(['invalidRequest', 'Several fields have this name. Use the ID.', 'fields', 0]);
    expect(await w.refused(all, projects, { namesInAnswer: true })).toEqual(['invalidRequest', 'Several fields have the same name. Ask for IDs instead.', 'namesInAnswer']);
    // A hidden namesake is not mentioned, and an ID is never taken for a name.
    expect((await w.query(person({ fields: { [p.owner]: 'hidden' } }), projects, { fields: ['budget'] })).records[0]?.fields).toEqual({ [p.budget]: null });
    expect((await w.query(all, projects, { fields: [p.name] })).records[0]?.fields).toEqual({ [p.name]: 'Roof' });
  });
  it('answers for a missing table, one in the trash and one without rights alike', async () => {
    const w = world();
    const missing = ['notFound', 'This table does not exist'];
    expect(await w.refused(all, 'tblAAAAAAAAAAAAAA', {})).toEqual(missing);
    for (const permissions of [[], ['record.create' as const, 'record.delete' as const]]) expect(await w.refused(person({ permissions: { [projects]: permissions } }), projects, {})).toEqual(missing);
    w.db.prepare("UPDATE tables SET deleted_at = 't' WHERE id = ?").run(projects);
    expect(await w.refused(all, projects, {})).toEqual(missing);
  });
  it('does not take a name like "__proto__" for something else', async () => {
    const w = world();
    w.create(projects, { [p.name]: 'Roof' });
    w.db.prepare("UPDATE fields SET name = '__proto__' WHERE id = ?").run(p.name);
    w.store.memory.schemaChanged(w.commits[0]?.baseId ?? 'appX');
    const { records } = await w.query(all, projects, { fields: ['__proto__'], namesInAnswer: true });
    expect(JSON.stringify(records[0]?.fields)).toBe('{"__proto__":"Roof"}');
    expect(await w.refused(all, projects, { fields: ['constructor'] })).toMatchObject(['notFound', 'This field does not exist', 'fields', 0]);
  });
});

describe('a view', () => {
  it('brings filter, groups, sort and fields; the own filter adds to it, own sort and fields replace', async () => {
    const w = world();
    w.create(projects, { [p.name]: 'A', [p.budget]: 1, [p.status]: options.done }, { [p.name]: 'B', [p.budget]: 3, [p.status]: options.open }, { [p.name]: 'C', [p.budget]: 2, [p.status]: options.done }, { [p.name]: 'secret' });
    const viewId = w.view(projects, {
      filter: where(p.name, 'doesNotContain', 'secret'), group: [{ fieldId: p.status, direction: 'asc' }], sort: [{ fieldId: p.budget, direction: 'desc' }],
      fields: [{ fieldId: p.budget, hidden: false }, { fieldId: p.name, hidden: false }, ...Object.values(p).filter((id) => id !== p.budget && id !== p.name && id !== p.status).map((fieldId) => ({ fieldId, hidden: true }))],
    });
    expect(await w.names(all, projects, { viewId })).toEqual(['B', 'C', 'A']);
    expect(Object.keys((await w.query(all, projects, { viewId })).records[0]?.fields ?? {})).toEqual([p.budget, p.name, p.status, look.taskTitles, look.taskMentions]);
    expect(await w.names(all, projects, { viewId, filter: { match: 'all', items: [{ field: 'budget', operator: 'lt', value: 3 }] }, sort: [{ field: 'name', direction: 'asc' }] })).toEqual(['A', 'C']);
    expect((await w.query(all, projects, { viewId, fields: ['nr'] })).records.map((record) => record.fields)).toEqual([{ [p.nr]: 2 }, { [p.nr]: 3 }, { [p.nr]: 1 }]);
  });
  it('is only found by its owner if personal, in its own table, outside the trash and in good order', async () => {
    const w = world();
    w.create(contracts, { [c.title]: 'X' });
    const own = w.view(projects, {}, users.ada);
    const unknown = ['notFound', 'This view does not exist', 'viewId'];
    expect(await w.refused(all, projects, { viewId: own })).toBe('answered');
    expect(await w.refused(person({ userId: users.ben }), projects, { viewId: own })).toEqual(unknown);
    expect(await w.refused(person({ userId: null }), projects, { viewId: own })).toEqual(unknown);
    expect(await w.refused(all, contracts, { viewId: own })).toEqual(unknown);
    expect(await w.refused(all, projects, { viewId: w.view(projects, { sort: 'nonsense' as never }) })).toEqual(unknown);
    expect(await w.refused(all, projects, { viewId: w.view(projects, { type: 'form', title: 'F', intro: '', thanks: '', fields: [] }) })).toEqual(['invalidRequest', 'A form shows no records', 'viewId']);
    const trashed = w.view(projects, {});
    w.db.prepare("UPDATE views SET deleted_at = 't' WHERE id = ?").run(trashed);
    expect(await w.refused(all, projects, { viewId: trashed })).toEqual(unknown);
  });
  it('with a condition on a deleted field shows nothing, for everyone', async () => {
    const w = world();
    w.create(projects, { [p.name]: 'A' });
    const viewId = w.view(projects, { filter: where('fldAAAAAAAAAAAAAA', 'isNot', 'x'), sort: [{ fieldId: 'fldAAAAAAAAAAAAAA', direction: 'asc' }] });
    expect(await w.names(all, projects, { viewId })).toEqual([]);
  });
});

describe('one record', () => {
  it('hidden, deleted and missing answer the same', () => {
    const w = world();
    const [roof = 'recX', secret = 'recX', gone = 'recX', task = 'recX'] = [...w.create(projects, { [p.name]: 'Roof' }, { [p.name]: 'secret' }, { [p.name]: 'Gone' }), ...w.create(tasks, { [t.title]: 'T' })];
    w.db.prepare("UPDATE records SET deleted_at = 't' WHERE id = ?").run(gone);
    w.store.memory.schemaChanged(w.commits[0]?.baseId ?? 'appX', { tables: [projects], blank: new Set() });
    const ben = person({ rows: { [projects]: [where(p.name, 'doesNotContain', 'secret')] } });
    const read = (id: Rec) => () => readRecord(w.reads, ben, projects, id);
    expect(read(roof)().id).toBe(roof);
    for (const id of [secret, gone, task, 'recAAAAAAAAAAAAAA'] as Rec[]) {
      expect(read(id)).toThrow(refusal('notFound', 'recordId') as Error);
      expect(read(id)).toThrow('This record does not exist');
    }
  });
});
