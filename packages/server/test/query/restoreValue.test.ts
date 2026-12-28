import { describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import type { Gate } from '../../src/data/gate.ts';
import { recordHistory } from '../../src/data/query/history.ts';
import { restoreValue } from '../../src/data/query/restoreValue.ts';
import { deleteRecords } from '../../src/data/records/write.ts';
import { options, p, refusal, t, tables, users } from '../records/fixture.ts';
import { notSecret, person, world } from './fixture.ts';
import type { World } from './fixture.ts';

const { projects, tasks } = tables;
type Rec = Id<'record'>;
const ben = person({ userId: users.ben });
const entries = async (w: World, id: Rec, who = person()) => (await recordHistory(w.reads, who, projects, id)).entries;
const back = (w: World, id: Rec, entry: string, fieldId: Id<'field'>, more: { who?: Gate; side?: 'before' | 'after'; ifRevision?: number } = {}) =>
  restoreValue(w.store, more.who ?? ben, { tableId: projects, recordId: id, entry, fieldId, side: more.side ?? 'before', ifRevision: more.ifRevision });
function start(fields: Record<string, unknown> = { [p.name]: 'Roof', [p.budget]: 1 }) {
  const w = world();
  const [id = 'recX'] = w.create(projects, fields);
  return { w, id, cell: (field: Id<'field'>) => w.cell(projects, id, field) };
}

describe('restore this value', () => {
  it('writes the old or the new value of an entry, and is an entry itself', async () => {
    const { w, id, cell } = start();
    w.update(projects, id, { [p.name]: 'Attic', [p.budget]: 2 });
    w.update(projects, id, { [p.name]: 'Cellar' });
    const [, attic] = await entries(w, id);
    back(w, id, attic!.id, p.name);
    expect([cell(p.name), cell(p.budget)]).toEqual(['Roof', 2]);
    back(w, id, attic!.id, p.name, { side: 'after' });
    expect(cell(p.name)).toBe('Attic');
    const [last] = await entries(w, id);
    expect(last).toMatchObject({ kind: 'recordUpdated', by: { name: 'Ben' }, via: 'app', changes: { [p.name]: { from: 'Roof', to: 'Attic' } } });
  });
  it('empties a cell that was empty, and brings back options and people', async () => {
    const { w, id, cell } = start({ [p.name]: 'Roof', [p.status]: options.open, [p.team]: [users.ada, users.ben] });
    w.update(projects, id, { [p.status]: options.done, [p.team]: [], [p.budget]: 5 });
    const [last] = await entries(w, id);
    for (const field of [p.status, p.team, p.budget]) back(w, id, last!.id, field);
    expect([cell(p.status), cell(p.team), cell(p.budget)]).toEqual([options.open, [users.ada, users.ben], null]);
  });
  it('finds the links of that time by going back, without records that are gone', async () => {
    const { w, id, cell } = start();
    const [dig = 'recX', paint = 'recX', sand = 'recX'] = w.create(tasks, { [t.title]: 'Dig' }, { [t.title]: 'Paint' }, { [t.title]: 'Sand' });
    w.update(projects, id, { [p.tasks]: [dig, paint] });
    w.update(projects, id, { [p.tasks]: [paint, sand] });
    w.update(projects, id, { [p.tasks]: [] });
    const second = (await entries(w, id)).filter((entry) => entry.changes[p.tasks])[1]!;
    back(w, id, second.id, p.tasks);
    expect(new Set(cell(p.tasks) as string[])).toEqual(new Set([dig, paint]));
    back(w, id, second.id, p.tasks, { side: 'after' });
    expect(new Set(cell(p.tasks) as string[])).toEqual(new Set([paint, sand]));
    deleteRecords(w.store, w.all, { tableId: tasks, ids: [dig] });
    back(w, id, second.id, p.tasks);
    expect(cell(p.tasks)).toEqual([paint]);
  });
  it('needs the right to write the field', async () => {
    const { w, id, cell } = start();
    w.update(projects, id, { [p.name]: 'Attic' });
    const [last] = await entries(w, id);
    const refused = (rights: Parameters<typeof person>[0], code: string) => { expect(() => back(w, id, last!.id, p.name, { who: person({ userId: users.ben, ...rights }) })).toThrow(refusal(code) as Error); };
    refused({ fields: { [p.name]: 'readOnly' } }, 'notAllowed');
    refused({ permissions: { [projects]: ['record.read'] } }, 'notAllowed');
    refused({ readOnly: true }, 'notAllowed');
    refused({ fields: { [p.name]: 'hidden' } }, 'notFound');
    expect(cell(p.name)).toBe('Attic');
  });
  it('brings back nothing that the history does not show: hidden records, computed fields, other entries', async () => {
    const { w, id } = start();
    const [secret = 'recX'] = w.create(tasks, { [t.title]: 'secret' });
    w.update(projects, id, { [p.tasks]: [secret] });
    w.update(projects, id, { [p.tasks]: [] });
    const [last] = await entries(w, id);
    const limited = person({ userId: users.ben, rows: notSecret });
    expect(() => back(w, id, last!.id, p.tasks, { who: limited })).toThrow(refusal('notFound', 'fieldId') as Error);
    expect(() => back(w, id, last!.id, p.budget)).toThrow(refusal('notFound', 'fieldId') as Error);
    expect(() => back(w, id, last!.id, p.count)).toThrow(refusal('invalidValue', 'fieldId') as Error);
    const [other = 'recX'] = w.create(projects, { [p.name]: 'Other' });
    const [foreign] = await entries(w, other);
    for (const entry of [foreign!.id, 'nonsense', `${last!.id.slice(0, -2)}AA`]) expect(() => back(w, id, entry, p.name)).toThrow(refusal('invalidRequest', 'entry') as Error);
  });
  it('refuses a changed record if asked to, and a value that is no longer possible', async () => {
    const { w, id } = start();
    w.update(projects, id, { [p.name]: 'Attic', [p.owner]: users.ada });
    w.update(projects, id, { [p.owner]: null });
    const [last, before] = await entries(w, id);
    expect(() => back(w, id, before!.id, p.name, { ifRevision: 1 })).toThrow(refusal('conflict') as Error);
    w.db.prepare("UPDATE users SET status = 'removed' WHERE id = ?").run(users.ada);
    expect(() => back(w, id, last!.id, p.owner)).toThrow(refusal('notFound', 'fieldId') as Error);
  });
});
