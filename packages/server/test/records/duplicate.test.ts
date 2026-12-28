import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { linkNamed, Room } from '../../src/data/files/copies.ts';
import { StorageUse } from '../../src/data/files/storage.ts';
import type { Gate } from '../../src/data/gate.ts';
import { duplicateRecords } from '../../src/data/records/write.ts';
import { fileWorld, PNG, sent } from '../attachments/fixture.ts';
import { c, eventsAfter, gate, lastSeq, options, p, refusal, rowsIn, t, tables, users, where, world } from './fixture.ts';
import type { World } from './fixture.ts';

const { projects, tasks, contracts } = tables;
const onPage = { door: { via: 'page', pageId: newId('page'), draft: false } } as const;
function copy(w: World, ids: readonly string[], as: Gate = w.all, tableId: Id<'table'> = projects, storageBytes = 100_000) {
  const { records, leftOut, files } = duplicateRecords(w.store, as, { tableId, ids: ids as Id<'record'>[] }, new Room(w.db, { use: new StorageUse(), storageBytes: () => storageBytes }));
  return { ids: records.map(({ id }) => id), id: records[0]?.id ?? newId('record'), leftOut, files };
}

describe('a copy of a record', () => {
  it('has the values of the original, a number of its own, and is an ordinary new record for everybody else', () => {
    const w = world();
    const [house] = w.create(projects, { [p.name]: 'House', [p.status]: options.open, [p.tags]: [options.done, options.open], [p.budget]: 12.5, [p.owner]: users.ben, [p.team]: [users.ben, users.ada] });
    const [task] = w.create(tasks, { [t.title]: 'Roof', [t.project]: [house] });
    const seq = lastSeq(w.db);
    const { id, leftOut } = copy(w, [house!]);
    expect(w.get(projects, id)?.cells).toMatchObject({ [p.name]: 'House', [p.status]: options.open, [p.tags]: [options.done, options.open], [p.budget]: 12.5, [p.owner]: users.ben, [p.team]: [users.ben, users.ada] });
    expect(w.get(projects, id)?.number).toBe(2);
    expect(eventsAfter(w.db, seq).filter((event) => event.id === id)).toEqual([expect.objectContaining({ kind: 'recordCreated', revision: 1 })]);
    // A task has one project. It stays with the first one, and whoever copied it hears that.
    expect([w.cell(tasks, task!, t.project), w.cell(projects, id, p.tasks) ?? [], w.cell(projects, id, p.count)]).toEqual([[house], [], 0]);
    expect(leftOut).toEqual([p.tasks]);
  });
  it('is linked to the same records where they can have several', () => {
    const w = world();
    const [house] = w.create(projects, { [p.name]: 'House' });
    const [other] = w.create(tasks, { [t.title]: 'Other' });
    const [roof] = w.create(tasks, { [t.title]: 'Roof', [t.project]: [house], [t.blocks]: [other], [t.mentions]: [house] });
    const { id, leftOut } = copy(w, [roof!], w.all, tasks);
    expect([w.cell(tasks, id, t.project), w.cell(tasks, id, t.blocks), w.cell(tasks, id, t.mentions), w.cell(tasks, id, t.label)]).toEqual([[house], [other], [house], 'Roof @ House']);
    expect([w.cell(projects, house!, p.tasks), w.cell(tasks, other!, t.blockedBy), leftOut]).toEqual([[roof, id], [roof, id], []]);
  });
  it('several at once are one change, also when they are linked to each other', () => {
    const w = world();
    const [one, two] = w.create(tasks, { [t.title]: 'One' }, { [t.title]: 'Two' });
    w.update(tasks, one!, { [t.blocks]: [two] });
    const commits = w.commits.length;
    const { ids } = copy(w, [two!, one!, two!], w.all, tasks);
    expect(ids.map((id) => w.cell(tasks, id, t.title))).toEqual(['Two', 'One']);
    expect([w.cell(tasks, ids[1]!, t.blocks), w.cell(tasks, ids[0]!, t.blockedBy) ?? []]).toEqual([[two], [one]]);
    expect(w.commits.length).toBe(commits + 1);
  });
  it('an empty cell stays empty, although the field has a default value', () => {
    const w = world();
    w.db.prepare("UPDATE fields SET default_value = ? WHERE id = ?").run(JSON.stringify({ is: 'value', value: 5 }), p.budget);
    const [house] = w.create(projects, { [p.name]: 'House', [p.budget]: null });
    expect(w.cell(projects, copy(w, [house!]).id, p.budget)).toBeNull();
  });
});

describe('nobody gets more out of a copy than they have', () => {
  const start = () => {
    const w = world();
    const [house] = w.create(projects, { [p.name]: 'House', [p.budget]: 99, [p.status]: options.done });
    return { w, house: house! };
  };
  it('what is hidden or only for reading is not in it, and not said', () => {
    const { w, house } = start();
    const { id, leftOut } = copy(w, [house], gate({ fields: { [p.budget]: 'hidden', [p.status]: 'readOnly' } }));
    expect([w.cell(projects, id, p.name), w.cell(projects, id, p.budget), w.cell(projects, id, p.status), leftOut]).toEqual(['House', null, null, []]);
  });
  it('a linked record that is hidden is not in it, and not said', () => {
    const w = world();
    const [open, secret] = w.create(tasks, { [t.title]: 'Open' }, { [t.title]: 'Secret' });
    const [one] = w.create(tasks, { [t.title]: 'One', [t.blocks]: [open, secret] });
    const { id, leftOut } = copy(w, [one!], gate({ links: { [tasks]: { recordFilters: [where(t.title, 'isNot', 'Secret')], nameReadable: true } } }), tasks);
    expect([w.cell(tasks, id, t.blocks), leftOut]).toEqual([[open], []]);
  });
  it('somebody they may not know is left out, and they hear it', () => {
    const w = world();
    const [house] = w.create(projects, { [p.team]: [users.ada, users.ben], [p.owner]: users.ben });
    const { id, leftOut } = copy(w, [house!], gate({ strangers: [users.ben] }));
    expect([w.cell(projects, id, p.team), w.cell(projects, id, p.owner), leftOut]).toEqual([[users.ada], null, [p.owner, p.team]]);
  });
  it('a hidden record answers like a missing one, and nothing is saved', () => {
    const { w, house } = start();
    const [seen] = w.create(projects, { [p.name]: 'Seen' });
    const before = rowsIn(w.db);
    const some = gate({ rows: { [projects]: [where(p.name, 'is', 'Seen')] } });
    expect(() => copy(w, [seen!, house], some)).toThrow(refusal('notFound', 'ids', 1));
    expect(() => copy(w, [seen!, newId('record')], some)).toThrow(refusal('notFound', 'ids', 1));
    expect(rowsIn(w.db)).toEqual(before);
  });
  it('it needs the right to create, and one to write', () => {
    const { w, house } = start();
    expect(() => copy(w, [house], gate({ permissions: { [projects]: ['record.read', 'record.update'] } }))).toThrow(refusal('notAllowed'));
    expect(() => copy(w, [house], gate({ readOnly: true }))).toThrow(refusal('notAllowed'));
  });
  it('who could not see the copy does not get one', () => {
    const { w, house } = start();
    const rule = gate({ fields: { [p.status]: 'readOnly' }, rows: { [projects]: [{ match: 'all', items: [{ fieldId: p.status, operator: 'is', value: options.done }] }] } });
    expect(() => copy(w, [house], rule)).toThrow(refusal('notAllowed', 'ids', 0));
  });
  it('through a page only if every field it shows can be filled in there', () => {
    const { w, house } = start();
    const others = Object.values(p).filter((id) => id !== p.name && id !== p.count);
    const shown = (budget: 'readOnly' | 'hidden') => gate({ ...onPage, fields: { ...Object.fromEntries(others.map((id) => [id, 'hidden' as const])), [p.count]: 'readOnly', [p.budget]: budget } });
    expect(() => copy(w, [house], shown('readOnly'))).toThrow(refusal('notAllowed'));
    expect(w.cell(projects, copy(w, [house], shown('hidden')).id, p.name)).toBe('House');
  });
});

describe('files', () => {
  it('the copy has files of its own, which stay when the original loses them', async () => {
    const w = fileWorld();
    const [house] = w.create(projects, { [p.name]: 'House' });
    const [plan] = [await w.upload(house!, sent('plan.png'))];
    const { id, files } = copy(w, [house!]);
    expect(await linkNamed(w.db, w.context.files, files)).toEqual([]);
    const [mine] = w.cell(projects, id, p.files) as Id<'attachment'>[];
    expect(mine).not.toBe(plan);
    expect(w.rows().map((row) => [row['record_id'], row['filename'], row['uploaded_by']])).toEqual(expect.arrayContaining([[house, 'plan.png', users.ada], [id, 'plan.png', users.ada]]));
    const first = w.rows().find((row) => row['id'] === plan);
    await w.context.files.remove(String(first?.['storage_name']));
    expect(await w.read(id, mine!)).toBe(PNG);
    expect(w.db.prepare('SELECT count(*) AS n FROM sync_files').get()).toEqual({ n: 0 });
  });
  it('a full storage takes no copy, and nothing stays behind', async () => {
    const w = fileWorld();
    const [house] = w.create(projects, { [p.name]: 'House' });
    await w.upload(house!);
    const before = [rowsIn(w.db), w.rows()];
    expect(() => copy(w, [house!], w.all, projects, PNG.length * 2 - 1)).toThrow(refusal('tooLarge'));
    expect([rowsIn(w.db), w.rows()]).toEqual(before);
    expect(copy(w, [house!], w.all, projects, PNG.length * 2).files).toHaveLength(1);
  });
  it('a contract that belongs to one project stays there', () => {
    const w = world();
    const [contract] = w.create(contracts, { [c.title]: 'Contract' });
    const [house] = w.create(projects, { [p.name]: 'House', [p.contract]: [contract] });
    const { id, leftOut } = copy(w, [house!]);
    expect([w.cell(projects, house!, p.contract), w.cell(projects, id, p.contract) ?? [], leftOut]).toEqual([[contract], [], [p.contract]]);
  });
});
