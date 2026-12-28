import { newId } from '@sharetable/shared';
import type { Expression, FieldType, FieldWrite, Id, TriggerData } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { baseId, c, options, p, t, tables, users } from '../records/fixture.ts';
import { call, from, runWorld, say, text, update } from './running.ts';
import type { RunWorld } from './running.ts';

/** Adds fields that the usual base doesn't have. */
function withFields(w: RunWorld, tableId: Id<'table'>, ...types: [FieldType, unknown?][]): Id<'field'>[] {
  const ids = types.map(() => newId('field'));
  w.store.structure(baseId, () => {
    types.forEach(([type, settings = {}], index) => w.db.prepare("INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, 99, 't')").run(ids[index]!, tableId, type, type, JSON.stringify(settings)));
    return { value: null };
  });
  return ids;
}
function project(): RunWorld & { id: Id<'record'>; others: Id<'record'>[]; /** Writes one field and gives its cell, or the message. */ write(field: Id<'field'>, value: FieldWrite, trigger?: TriggerData): Promise<unknown> } {
  const w = runWorld();
  const [id = 'rec'] = w.create(tables.projects, { [p.name]: 'A' });
  const others = w.create(tables.tasks, { [t.title]: 'One' }, { [t.title]: 'Two' }, { [t.title]: 'Three, four' });
  return Object.assign(w, {
    id, others,
    async write(field: Id<'field'>, value: FieldWrite, trigger: TriggerData = {}) {
      const run = await w.go([update(tables.projects, say(id), { [field]: value })], trigger);
      return run.status === 'succeeded' ? w.cell(tables.projects, id, field) : run.steps[0]?.error;
    },
  });
}

describe('writing values of steps into fields', () => {
  it('finds options by name or ID, and never invents one', async () => {
    const w = project();
    expect(await w.write(p.status, say('Open'))).toBe(options.open);
    expect(await w.write(p.status, say('done'))).toBe(options.done);
    expect(await w.write(p.status, say(options.open))).toBe(options.open);
    expect(await w.write(p.status, say([options.done]))).toBe(options.done);
    expect(await w.write(p.status, say('Opn'))).toBe('Field “status”: This option does not exist.');
    expect(await w.write(p.status, say(['Open', 'Done']))).toBe('Field “status”: This field takes one value, not a list.');
    expect(await w.write(p.tags, say('Open, Done'))).toEqual([options.open, options.done]);
    expect(await w.write(p.tags, say('Open'))).toEqual([options.open]);
    // The option of another field counts by its name, one of this field by its ID, also under an old name.
    const other = { id: newId('option'), name: 'Done', color: 'red' };
    expect(await w.write(p.status, from('trigger', 'cells', 'x'), { cells: { x: other } as never })).toBe(options.done);
    expect(await w.write(p.status, from('trigger', 'cells', p.status), { cells: { [p.status]: { id: options.open, name: 'Old name', color: 'red' } } })).toBe(options.open);
    expect(w.store.memory.schema(baseId)?.fields.get(p.status)?.options).toMatchObject({ options: [{ id: options.open }, { id: options.done }] });
  });
  it('takes records as text, list, object, lookup or name', async () => {
    const w = project();
    const [one = 'rec', two = 'rec', three = 'rec'] = w.others;
    expect(await w.write(p.tasks, say(`${one}, ${two}`))).toEqual([one, two]);
    expect(await w.write(p.tasks, say([three, one]))).toEqual([three, one]);
    expect(await w.write(p.tasks, say('Three, four'))).toEqual([three]);
    expect(await w.write(p.tasks, say('One, Two'))).toEqual([one, two]);
    expect(await w.write(p.tasks, from('trigger'), { id: two })).toEqual([two]);
    const lookup = [{ linkedRecordId: newId('record'), value: [{ id: one, name: 'One' }, { id: two, name: 'Two' }] }, { linkedRecordId: newId('record'), value: null }];
    expect(await w.write(p.tasks, from('trigger', 'cells', 'x'), { cells: { x: lookup } as never })).toEqual([one, two]);
    // What was there and a new one, as in automations that were made elsewhere.
    expect(await w.write(p.tasks, text(from('trigger', 'cells', 'x', 'id'), ', ', from('trigger', 'id')), { id: three, cells: { x: [{ id: one, name: 'One' }, { id: two, name: 'Two' }] } as never })).toEqual([one, two, three]);
    expect(await w.write(p.tasks, text(from('trigger', 'cells', 'x', 'id'), ', ', from('trigger', 'id')), { id: three, cells: {} })).toEqual([three]);
    expect(await w.write(p.tasks, say('Nobody'))).toBe('Field “tasks”: No single record has this name.');
    expect(await w.write(p.tasks, say(newId('record')))).toBe('Field “tasks”: A linked record does not exist.');
    expect(await w.write(p.tasks, say(''))).toBeNull();
    const [contract = 'rec', second = 'rec'] = w.create(tables.contracts, { [c.title]: 'C' }, { [c.title]: 'D' });
    expect(await w.write(p.contract, say([contract]))).toEqual([contract]);
    expect(await w.write(p.contract, say([contract, second]))).toBe('Field “contract”: This field takes one record.');
  });
  it('takes people by ID, object, address or name', async () => {
    const w = project();
    expect(await w.write(p.owner, say(users.ben))).toBe(users.ben);
    expect(await w.write(p.owner, from('trigger', 'actingUser'), { actingUser: { id: users.ada, name: 'Ada', email: 'ada@example.com' } })).toBe(users.ada);
    expect(await w.write(p.owner, say('ben@example.com'))).toBe(users.ben);
    expect(await w.write(p.team, say('Ada, Ben'))).toEqual([users.ada, users.ben]);
    expect(await w.write(p.owner, say('Zoe'))).toBe('Field “owner”: No single person has this name or address.');
  });
  it('converts numbers, texts, dates and yes or no', async () => {
    const w = project();
    const [done = 'fld', day = 'fld', moment = 'fld', share = 'fld'] = withFields(w, tables.projects, ['checkbox'], ['date', { format: 'us' }], ['dateTime', { format: 'iso', hour12: false, timeZone: 'America/Mexico_City' }], ['percent', { precision: 0 }]);
    expect([await w.write(p.budget, say('12')), await w.write(p.budget, say(['12.5'])), await w.write(share, say('50%'))]).toEqual([12, 12.5, 0.5]);
    expect(await w.write(p.budget, say(['1', '2']))).toBe('Field “budget”: This field takes one value, not a list.');
    expect(await w.write(p.name, say(['a', 'b']))).toBe('a, b');
    expect(await w.write(p.name, from('trigger', 'cells', p.team), { cells: { [p.team]: [{ id: users.ada, name: 'Ada' }] } })).toBe('Ada');
    expect(await w.write(p.name, from('trigger'), { id: newId('record') })).toBe('Field “name”: This value cannot become a text.');
    expect([await w.write(done, say(true)), await w.write(done, say(null)), await w.write(done, say('yes')), await w.write(done, say(false))]).toEqual([true, null, true, null]);
    expect(await w.write(done, say('perhaps'))).toBe('Field “checkbox”: Expected yes or no.');
    expect([await w.write(day, say('2026-12-25')), await w.write(day, say('12/25/2026')), await w.write(moment, say('2026-12-25'))]).toEqual(['2026-12-25', '2026-12-25', '2026-12-25T06:00:00.000Z']);
    // A moment falls on the day it has in its field, in the zone it names, or else in the zone of the base.
    const late = '2026-12-25T03:00:00.000Z';
    expect(await w.write(day, from('trigger', 'cells', moment), { cells: { [moment]: late } })).toBe('2026-12-24');
    expect(await w.write(day, say(late))).toBe('2026-12-25');
    expect(await w.write(day, call('runTimeIn', 'Asia/Tokyo'))).toBe('2026-12-25');
    w.clock.ms = Date.parse('2026-12-25T16:00:00Z');
    expect(await w.write(day, call('runTimeIn', 'Asia/Tokyo'))).toBe('2026-12-26');
    expect(await w.write(day, say('soon'))).toMatch(/^Field “date”: This text is not a date/);
  });
  it('refuses errors of formulas, fields of the server, and files of other records', async () => {
    const w = project();
    expect(await w.write(p.budget, from('trigger', 'cells', t.label), { cells: { [t.label]: { error: 'DIV_ZERO', message: 'Division by zero' } } })).toBe('Field “budget”: the value comes from a formula with an error (Division by zero).');
    expect(await w.write(p.count, say(1))).toBe('Field “count”: This field is filled by the server.');
    expect(await w.write(p.files, say([newId('attachment')]))).toBe('Field “files”: A file cannot be copied from another record yet.');
  });
});

describe('adding to what is there', () => {
  const adding = (value: Expression): FieldWrite => ({ add: value });
  it('keeps the links, options and people that are in the cell', async () => {
    const w = project();
    const [one = 'rec', two = 'rec'] = w.others;
    expect(await w.write(p.tasks, adding(say(one)))).toEqual([one]);
    expect(await w.write(p.tasks, adding(say(`${two}, ${one}`)))).toEqual([one, two]);
    expect(await w.write(p.tasks, adding(say(null)))).toEqual([one, two]);
    expect([await w.write(p.tags, say('Done')), await w.write(p.tags, adding(say('Open')))]).toEqual([[options.done], [options.done, options.open]]);
    expect([await w.write(p.team, adding(say('Ada'))), await w.write(p.team, adding(say(users.ben)))]).toEqual([[users.ada], [users.ada, users.ben]]);
  });
  it('only works where several values fit', async () => {
    const w = project();
    expect(await w.write(p.budget, adding(say(1)))).toBe('Field “budget”: Only a field for several values can be added to.');
    const [contract = 'rec', second = 'rec'] = w.create(tables.contracts, { [c.title]: 'C' }, { [c.title]: 'D' });
    expect([await w.write(p.contract, adding(say(contract))), await w.write(p.contract, adding(say(contract)))]).toEqual([[contract], [contract]]);
    expect(await w.write(p.contract, adding(say(second)))).toBe('Field “contract”: This field takes one record and already has another one.');
  });
});
