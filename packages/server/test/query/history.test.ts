import { describe, expect, it } from 'vitest';
import type { Actor, Cause, HistoryAnswer, Id } from '@sharetable/shared';
import type { Gate } from '../../src/data/gate.ts';
import { HISTORY_PAGE, recordHistory } from '../../src/data/query/history.ts';
import { recordMatches } from '../../src/data/query/matches.ts';
import { createRecords, deleteRecords, restoreRecords, updateRecords } from '../../src/data/records/write.ts';
import { c, options, p, refusal, t, tables, users, where } from '../records/fixture.ts';
import { look, notSecret, person, world } from './fixture.ts';
import type { World } from './fixture.ts';

const { projects, tasks, contracts } = tables;
type Rec = Id<'record'>;
const history = (w: World, who: Gate, tableId: Id<'table'>, id: Rec, before?: string): Promise<HistoryAnswer> => recordHistory(w.reads, who, tableId, id, before);
const ben = person({ userId: users.ben, rows: notSecret });
const only = (answer: HistoryAnswer, field: Id<'field'>) => answer.entries.flatMap((entry) => entry.changes[field] ?? []);

describe('the history of a record', () => {
  it('tells what changed, by whom and how, newest first', async () => {
    const w = world();
    const [id = 'recX'] = createRecords(w.store, person(), { tableId: projects, records: [{ fields: { [p.name]: 'Roof', [p.status]: options.open } }] }).records.map((record) => record.id);
    const as = (cause: Cause, actor?: Actor) => person({ cause, ...(actor ? { actor } : {}) });
    const save = (who: Gate, fields: Record<string, unknown>) => { w.clock.ms += 1000; updateRecords(w.store, who, { tableId: projects, records: [{ id, fields }] }); };
    save(as({ userId: users.ben, via: 'api', tokenId: 'tokSecret' }), { [p.status]: options.done });
    save(as({ userId: users.ben, via: 'automation', automation: { automationId: 'wflSecret', runId: 'runSecret', depth: 1 } }), { [p.budget]: 5 });
    deleteRecords(w.store, w.all, { tableId: projects, ids: [id] });
    restoreRecords(w.store, w.all, { tableId: projects, ids: [id] });
    const { entries, next } = await history(w, person(), projects, id);
    expect(next).toBeNull();
    expect(entries.map(({ kind, by, via }) => [kind, by, via])).toEqual([
      ['recordRestored', { id: users.ada, name: 'Ada' }, 'app'], ['recordDeleted', { id: users.ada, name: 'Ada' }, 'app'], ['recordUpdated', null, 'automation'],
      ['recordUpdated', { id: users.ben, name: 'Ben' }, 'api'], ['recordCreated', { id: users.ada, name: 'Ada' }, 'app'],
    ]);
    expect(entries[2]).toMatchObject({ at: '2026-12-25T10:00:02.000Z', changes: { [p.budget]: { from: null, to: 5 } } });
    expect(entries[3]?.changes[p.status]).toEqual({ from: { id: options.open, name: 'Open', color: 'blue' }, to: { id: options.done, name: 'Done', color: 'green' } });
    expect(JSON.stringify(entries)).not.toMatch(/Secret|revision|seq/);
  });
  it('leaves out hidden fields, and changes of nothing else without a hint', async () => {
    const w = world();
    const [id = 'recX'] = w.create(projects, { [p.name]: 'Roof', [p.budget]: 1 });
    w.update(projects, id, { [p.budget]: 2 });
    w.update(projects, id, { [p.name]: 'Attic', [p.budget]: 3 });
    const poor = person({ fields: { [p.budget]: 'hidden', [p.modified]: 'hidden', [p.modifiedBy]: 'hidden', [p.watchTime]: 'hidden' } });
    const { entries, next } = await history(w, poor, projects, id);
    expect(entries.map((entry) => entry.kind)).toEqual(['recordUpdated', 'recordCreated']);
    expect(entries[0]?.changes).toEqual({ [p.name]: { from: 'Roof', to: 'Attic' } });
    expect(entries[1]?.changes).not.toHaveProperty(p.budget);
    expect(next).toBeNull();
    expect((await history(w, person(), projects, id)).entries).toHaveLength(3);
  });
  it('shows links that came and went only as far as they are visible', async () => {
    const w = world();
    const quiet = { [p.modified]: 'hidden', [p.modifiedBy]: 'hidden', [p.watchTime]: 'hidden', [p.watchBy]: 'hidden', [p.count]: 'hidden', [look.taskTitles]: 'hidden' } as const;
    const limited = person({ rows: notSecret, fields: quiet });
    const [dig = 'recX', hidden = 'recX', paint = 'recX'] = w.create(tasks, { [t.title]: 'Dig' }, { [t.title]: 'secret' }, { [t.title]: 'Paint' });
    const [id = 'recX'] = w.create(projects, { [p.name]: 'House' });
    w.update(projects, id, { [p.tasks]: [dig, hidden] });
    w.update(projects, id, { [p.tasks]: [dig] });
    w.update(projects, id, { [p.tasks]: [dig, paint] });
    w.update(projects, id, { [p.tasks]: [paint, dig] });
    const answer = await history(w, limited, projects, id);
    expect(only(answer, p.tasks)).toEqual([{ added: [{ id: paint, name: 'Paint' }], removed: [] }, { added: [{ id: dig, name: 'Dig' }], removed: [] }]);
    expect(answer.entries).toHaveLength(3);
    expect(JSON.stringify(answer)).not.toContain(hidden);
    expect(only(await history(w, person(), projects, id), p.tasks)[1]).toEqual({ added: [], removed: [{ id: hidden, name: 'secret' }] });
    const nameless = person({ links: { [tasks]: { recordFilters: null, nameReadable: false } } });
    expect(only(await history(w, nameless, projects, id), p.tasks)[0]).toEqual({ added: [{ id: paint, name: '' }], removed: [] });
  });
  it('cuts old values of lookups, also of links, and drops a chain it cannot judge', async () => {
    const w = world();
    const [villa = 'recX', shed = 'recX'] = w.create(projects, { [p.name]: 'secret villa' }, { [p.name]: 'Shed' });
    const [dig = 'recX', hidden = 'recX'] = w.create(tasks, { [t.title]: 'Dig', [t.mentions]: [villa, shed] }, { [t.title]: 'secret' });
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House' });
    const [deal = 'recX'] = w.create(contracts, { [c.title]: 'Deal', [c.project]: [house] });
    w.update(projects, house, { [p.tasks]: [dig, hidden] });
    w.update(tasks, hidden, { [t.title]: 'secret again' });
    const answer = await history(w, ben, projects, house);
    expect(only(answer, look.taskTitles)).toEqual([{ from: null, to: [{ linkedRecordId: dig, value: 'Dig' }] }]);
    expect(only(answer, look.taskMentions)).toEqual([{ from: null, to: [{ linkedRecordId: dig, value: [{ id: shed, name: 'Shed' }] }] }]);
    expect(only(await history(w, person(), projects, house), look.taskTitles)).toHaveLength(2);
    expect(only(await history(w, ben, contracts, deal), look.projectTitles)).toEqual([]);
    expect(only(await history(w, person(), contracts, deal), look.projectTitles)).toHaveLength(2);
    expect(JSON.stringify([answer, await history(w, ben, contracts, deal)])).not.toMatch(/secret/);
  });
  it('says "too long" as it is, but not for a lookup that may be about hidden records', async () => {
    const w = world();
    const [task = 'recX', hidden = 'recX'] = w.create(tasks, { [t.title]: 'x'.repeat(11_000) }, { [t.title]: 'secret' });
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House', [p.tasks]: [task, hidden] });
    expect(only(await history(w, person(), projects, house), look.taskTitles)).toEqual([{ tooLong: true }]);
    expect(only(await history(w, ben, projects, house), look.taskTitles)).toEqual([]);
    expect(only(await history(w, ben, tasks, task), t.label)).toEqual([{ tooLong: true }, { tooLong: true }]);
  });
  it('leaves out values from a time when the field had another type', async () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House' });
    const event = (changes: object) => w.db.prepare("INSERT INTO events (at, kind, base_id, table_id, record_id, revision, changes, cause) VALUES ('t', 'recordUpdated', 'appX', ?, ?, 9, ?, '{\"userId\":null,\"via\":\"clock\"}')").run(projects, house, JSON.stringify(changes));
    event({ [p.tasks]: { from: 'secret', to: null } });
    event({ [p.name]: { added: ['recSecretAAAAAAA'], removed: [] } });
    event({ [p.name]: { from: [{ recordId: 'recSecretAAAAAAA', value: 'secret' }], to: null } });
    event({ [look.taskTitles]: { from: 'secret', to: null } });
    event({ [p.budget]: { from: 1, to: 2 } });
    for (const who of [person(), ben]) {
      const { entries } = await history(w, who, projects, house);
      expect(entries).toHaveLength(2);
      expect(entries[0]).toMatchObject({ by: null, via: 'system' });
    }
  });
  it('comes in pages that end where the visible part ends', async () => {
    const w = world();
    const [id = 'recX'] = w.create(projects, { [p.name]: 'Start', [p.budget]: 0 });
    // More hidden changes than are read at once.
    for (let index = 1; index <= 230; index += 1) w.update(projects, id, { [p.budget]: index });
    for (let index = 1; index <= HISTORY_PAGE - 1; index += 1) w.update(projects, id, { [p.name]: `N${index}` });
    const quiet = { [p.budget]: 'hidden', [p.modified]: 'hidden', [p.modifiedBy]: 'hidden' } as const;
    const poor = person({ fields: quiet });
    const first = await history(w, poor, projects, id);
    expect([first.entries.length, first.entries.at(-1)?.kind, first.next]).toEqual([HISTORY_PAGE, 'recordCreated', null]);
    w.update(projects, id, { [p.name]: 'One more' });
    const newer = await history(w, poor, projects, id);
    expect(newer.next).not.toBeNull();
    const older = await history(w, poor, projects, id, newer.next ?? '');
    expect(older).toMatchObject({ entries: [{ kind: 'recordCreated' }], next: null });
    expect((await history(w, person(), projects, id)).entries).toHaveLength(HISTORY_PAGE);
  });
  it('of a hidden, deleted or missing record or table answers the same', async () => {
    const w = world();
    const [secret = 'recX', gone = 'recX'] = w.create(projects, { [p.name]: 'secret' }, { [p.name]: 'Gone' });
    deleteRecords(w.store, w.all, { tableId: projects, ids: [gone] });
    for (const id of [secret, gone, 'recAAAAAAAAAAAAAA'] as Rec[]) await expect(history(w, ben, projects, id)).rejects.toEqual(refusal('notFound', 'recordId'));
    await expect(history(w, person({ permissions: { [projects]: [] } }), projects, secret)).rejects.toEqual(refusal('notFound'));
  });
});

describe('recordMatches', () => {
  it('reads full values with the eyes it is given', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House', [p.owner]: users.ben, [p.tasks]: w.create(tasks, { [t.title]: 'secret' }) });
    const eyes = (userId: Id<'user'>) => ({ userId, usersInMyGroups: new Set([userId]) });
    const mine = { match: 'all' as const, items: [{ fieldId: p.owner, operator: 'is' as const, value: { actor: 'currentUser' as const } }] };
    expect(recordMatches(w.store, house, mine, eyes(users.ben))).toBe(true);
    expect(recordMatches(w.store, house, mine, eyes(users.ada))).toBe(false);
    expect(recordMatches(w.store, house, where(p.tasks, 'contains', 'secret'), eyes(users.ada))).toBe(true);
    expect(recordMatches(w.store, 'recAAAAAAAAAAAAAA', { match: 'all', items: [] }, eyes(users.ada))).toBe(false);
    deleteRecords(w.store, w.all, { tableId: projects, ids: [house] });
    expect(recordMatches(w.store, house, mine, eyes(users.ben))).toBe(false);
  });
});
