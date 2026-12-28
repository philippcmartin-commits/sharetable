import { newId } from '@sharetable/shared';
import type { Condition } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { baseId, options, p, t, tables } from '../records/fixture.ts';
import { call, create, from, item, runWorld, say, step, text, update } from './running.ts';

/* Values that are empty, broken or written in another way than the field has them. */

const outputOf = (run: { steps: { output: unknown }[] }, place = 0): any => run.steps[place]?.output;

describe('fixed values in the conditions of "find records"', () => {
  const find = (...items: Condition[]) => step({ type: 'findRecords', tableId: tables.projects, limit: 10, by: { kind: 'conditions', filter: { match: 'all', items } } });
  it('mean the same as in the conditions of a branch: names of options, numbers with commas', async () => {
    const w = runWorld();
    const [a] = w.create(tables.projects, { [p.name]: 'A', [p.status]: options.open, [p.budget]: 1200 }, { [p.name]: 'B' });
    const run = await w.go([find({ fieldId: p.status, operator: 'is', value: 'Open' }), find({ fieldId: p.budget, operator: 'is', value: '1,200' }), find({ fieldId: p.status, operator: 'isAnyOf', value: [options.open] })]);
    for (const place of [0, 1, 2]) expect(outputOf(run, place).records.map((one: { id: string }) => one.id)).toEqual([a]);
  });
  it('an empty right side matches nothing, also with "is not"', async () => {
    const w = runWorld();
    w.create(tables.projects, { [p.name]: 'A' }, { [p.name]: 'B' });
    expect(outputOf(await w.go([find({ fieldId: p.name, operator: 'isNot', value: '' })])).records).toEqual([]);
    expect(outputOf(await w.go([find({ fieldId: p.name, operator: 'isNotEmpty' })])).records).toHaveLength(2);
  });
});

describe('values of steps', () => {
  it('a text with a broken formula in it is not written', async () => {
    const broken = { cells: { [p.budget]: { error: 'DIV_ZERO', message: 'Division by zero' } } } as never;
    const budget = from('trigger', 'cells', p.budget);
    for (const value of [text(budget, ' units'), call('trim', budget)]) {
      const run = await runWorld().go([create(tables.projects, { [p.name]: value })], broken);
      expect([run.status, run.steps[0]?.error]).toEqual(['failed', expect.stringContaining('formula with an error (Division by zero)')]);
    }
  });
  it('an empty text is an empty list: nothing is repeated', async () => {
    const w = runWorld();
    const run = await w.go([step({ type: 'repeat', items: text(from('trigger', 'cells', p.name)), steps: [create(tables.projects, { [p.name]: say('Made') })] })], { cells: { [p.name]: null } });
    expect([run.status, outputOf(run), w.db.prepare('SELECT count(*) AS n FROM records').get()]).toEqual(['succeeded', { processed: 0 }, { n: 0 }]);
  });
  it('a list is sorted by a lookup of options in the order of the options', async () => {
    const w = runWorld();
    const lookup = newId('field');
    w.store.structure(baseId, () => {
      w.db.prepare("INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, 'status', 'lookup', ?, 99, 't')").run(lookup, tables.tasks, JSON.stringify({ linkFieldId: t.project, targetFieldId: p.status }));
      return { value: null };
    });
    const one = (id: string, name: string) => ({ cells: { [lookup]: [{ linkedRecordId: 'rec00000000000001', value: { id, name, color: 'blue' } }] } });
    const list = [one(options.done, 'Done'), one(options.open, 'Open')];
    const run = await w.go([step({ type: 'sortList', list: from('trigger', 'list'), by: [{ path: ['cells', lookup], direction: 'asc' }] })], { list } as never);
    expect(outputOf(run).items).toEqual([list[1], list[0]]);
  });
  it('a moment out of a lookup falls on the day of its own field, however it is reached', async () => {
    const w = runWorld();
    const [due, time, lookup, loop] = [newId('field'), newId('field'), newId('field'), newId('step')];
    w.store.structure(baseId, () => {
      const add = w.db.prepare("INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, 99, 't')");
      add.run(due, tables.projects, 'due', 'date', JSON.stringify({ format: 'iso' }));
      add.run(time, tables.projects, 'time', 'dateTime', JSON.stringify({ format: 'iso', hour12: false, timeZone: 'America/Mexico_City' }));
      add.run(lookup, tables.tasks, 'times', 'lookup', JSON.stringify({ linkFieldId: t.project, targetFieldId: time }));
      return { value: null };
    });
    const [id] = w.create(tables.projects, { [p.name]: 'A' });
    const cell = from('trigger', 'cells', lookup);
    const cells = { [lookup]: [{ linkedRecordId: id, value: '2026-12-25T03:00:00.000Z' }] } as never;
    for (const value of [cell, from('trigger', 'cells', lookup, '0', 'value'), call('get', call('first', cell), 'value')]) {
      w.create(tables.projects, {});
      await w.go([update(tables.projects, say(id!), { [due]: say(null) }), update(tables.projects, say(id!), { [due]: value })], { cells });
      expect(w.cell(tables.projects, id!, due)).toBe('2026-12-24');
    }
    for (const value of [item(loop, 'value'), item(loop)]) {
      await w.go([update(tables.projects, say(id!), { [due]: say(null) }), step({ type: 'repeat', items: cell, steps: [update(tables.projects, say(id!), { [due]: value })] }, loop)], { cells });
      expect(w.cell(tables.projects, id!, due)).toBe('2026-12-24');
    }
  });
  it('the history shows what a step was about, although one of its values cannot be worked out', async () => {
    const [w, gone] = [runWorld(), newId('field')];
    const script = await w.go([step({ type: 'runScript', code: '', inputs: { a: say(1), b: from('trigger', 'cells', gone) }, secretNames: [], outputs: [] })], { cells: {} });
    const change = await w.go([update(tables.projects, from('trigger', 'cells', gone), { [p.name]: say('A') })], { cells: {} });
    expect([script, change].map((run) => [run.status, run.steps[0]?.input])).toEqual([['failed', { a: 1 }], ['failed', { tableId: tables.projects }]]);
  });
});
