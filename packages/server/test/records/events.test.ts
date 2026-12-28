import { describe, expect, it } from 'vitest';
import { updateRecords } from '../../src/data/records/write.ts';
import { addAutomation, eventsAfter, gate, lastSeq, options, p, t, tables, users, world } from './fixture.ts';

const { projects, tasks } = tables;

describe('events', () => {
  it('have old and new values, the revision and the cause, one per record and save', () => {
    const w = world();
    const cause = { userId: users.ben, via: 'automation', automation: { automationId: 'wflX', runId: 'runX', depth: 2 } } as const;
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House', [p.budget]: 5 });
    expect(eventsAfter(w.db)[0]).toMatchObject({ kind: 'recordCreated', id: house, revision: 1, after: null, names: null, subject: null, cause: { userId: users.ada, via: 'app' } });
    expect(eventsAfter(w.db)[0]?.changes).toMatchObject({ [p.name]: { from: null, to: 'House' }, [p.count]: { from: null, to: 0 }, [p.nr]: { from: null, to: 1 } });
    const before = lastSeq(w.db);
    w.clock.ms += 1000;
    updateRecords(w.store, gate({ userId: users.ben, cause }), { tableId: projects, records: [{ id: house, fields: { [p.budget]: null, [p.status]: options.open } }] });
    const events = eventsAfter(w.db, before);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: 'recordUpdated', revision: 2, cause });
    expect(events[0]?.changes).toEqual({
      [p.budget]: { from: 5, to: null }, [p.status]: { from: null, to: options.open },
      [p.modified]: { from: '2026-12-25T10:00:00.000Z', to: '2026-12-25T10:00:01.000Z' }, [p.modifiedBy]: { from: users.ada, to: users.ben },
    });
    expect(w.commits.at(-1)?.events[0]).toMatchObject({ seq: before + 1, recordId: house, revision: 2 });
  });
  it('carry the whole record and names only for tables with an automation that is on', () => {
    const w = world();
    addAutomation(w.db, projects, 'off');
    addAutomation(w.db, projects, 'pausedLoop');
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House' });
    expect(eventsAfter(w.db).every((event) => event.after === null && event.names === null)).toBe(true);
    addAutomation(w.db, tasks);
    const before = lastSeq(w.db);
    const [paint = 'recX'] = w.create(tasks, { [t.title]: 'Paint', [t.project]: [house], [t.mentions]: [house] });
    const [created, linked] = eventsAfter(w.db, before);
    expect(created).toMatchObject({ id: paint, names: { [house]: 'House' }, after: { [t.title]: 'Paint', [t.project]: [house], [t.label]: 'Paint @ House' } });
    expect(linked).toMatchObject({ id: house, after: null, names: null });
    addAutomation(w.db, projects);
    w.update(projects, house, { [p.budget]: 3 });
    expect(eventsAfter(w.db).at(-1)).toMatchObject({ names: { [paint]: 'Paint' }, after: { [p.name]: 'House', [p.budget]: 3, [p.tasks]: [paint], [p.nr]: 1, [p.created]: '2026-12-25T10:00:00.000Z', [p.modifiedBy]: users.ada } });
  });
  it('tell records that show a new name of a linked one, unless they changed themselves', () => {
    const w = world();
    addAutomation(w.db, tasks);
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House' });
    const [labelled = 'recX', mentions = 'recX'] = w.create(tasks, { [t.title]: 'A', [t.project]: [house] }, { [t.title]: 'B', [t.mentions]: [house] });
    const [blocked = 'recX'] = w.create(tasks, { [t.title]: 'C', [t.blockedBy]: [mentions] });
    let before = lastSeq(w.db);
    w.update(projects, house, { [p.name]: 'Villa' });
    const events = eventsAfter(w.db, before);
    expect(events.map((event) => [event.kind, event.id])).toEqual([['recordUpdated', house], ['recordUpdated', labelled], ['linkedNameChanged', mentions]]);
    expect(events[2]).toMatchObject({ changes: {}, revision: w.get(tasks, mentions)?.revision, names: { [house]: 'Villa' }, after: { [t.mentions]: [house] } });
    before = lastSeq(w.db);
    w.update(projects, house, { [p.budget]: 1 });
    expect(eventsAfter(w.db, before)).toHaveLength(1);
    before = lastSeq(w.db);
    w.update(tasks, mentions, { [t.title]: 'B2' });
    expect(eventsAfter(w.db, before).map((event) => [event.kind, event.id])).toEqual([['recordUpdated', mentions], ['linkedNameChanged', blocked]]);
  });
});

describe('last modified', () => {
  it('changes for direct edits, not for recalculation', () => {
    const w = world();
    const [house = 'recX', garden = 'recX'] = w.create(projects, { [p.name]: 'House' }, { [p.budget]: 1 });
    expect(w.cell(projects, house, p.watchTime)).toBe('2026-12-25T10:00:00.000Z');
    expect(w.cell(projects, garden, p.watchTime)).toBeNull();
    const [task = 'recX'] = w.create(tasks, { [t.title]: 'A', [t.project]: [house] });
    const at = (seconds: number) => `2026-12-25T10:00:0${seconds}.000Z`;
    const ben = gate({ userId: users.ben });
    const save = (fields: Record<string, unknown>) => { w.clock.ms += 1000; updateRecords(w.store, ben, { tableId: projects, records: [{ id: house, fields }] }); };
    save({ [p.budget]: 9 });
    expect(w.get(projects, house)).toMatchObject({ modifiedAt: at(1), modifiedBy: users.ben, cells: { [p.watchTime]: at(0), [p.watchBy]: users.ada } });
    save({ [p.name]: 'Villa' });
    expect(w.get(projects, house)).toMatchObject({ modifiedAt: at(2), cells: { [p.watchTime]: at(2), [p.watchBy]: users.ben } });
    expect(w.get(tasks, task), 'its label was recalculated').toMatchObject({ modifiedAt: at(0), modifiedBy: users.ada, cells: { [t.label]: 'A @ Villa' } });
  });
  it('counts a link made from the other side, but not a watched count that follows from it', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, { [p.budget]: 1 });
    const [task = 'recX'] = w.create(tasks, {});
    w.clock.ms += 3000;
    w.update(projects, house, { [p.tasks]: [task] });
    expect(w.cell(tasks, task, t.watchLinks)).toBe('2026-12-25T10:00:03.000Z');
    expect([w.cell(projects, house, p.count), w.cell(projects, house, p.watchTime)]).toEqual([1, null]);
  });
});
