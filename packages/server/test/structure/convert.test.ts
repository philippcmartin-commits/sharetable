import { describe, expect, it } from 'vitest';
import { FIELD_TYPES } from '@sharetable/shared';
import type { FieldType, Id, StoredCell } from '@sharetable/shared';
import { input, workshop } from './workshop.ts';
import type { Workshop } from './workshop.ts';

const red = { id: 'selAAAAAAAAAAAAAA', name: 'Red', color: 'red' };
const blue = { id: 'selBBBBBBBBBBBBBB', name: 'Blue', color: 'blue' };
type FieldId = Id<'field'>;

/** One table with a name and a field of the given type; `values` become records in this order. */
function column(w: Workshop, type: string, options: unknown, values: unknown[]) {
  const made = w.table('Things', input('Name', 'text'), input('Value', type, options));
  const [name, value] = made.fieldIds as [FieldId, FieldId];
  const ids = values.map((one, index) => w.add(made.id, { [name]: `Thing ${index}`, ...(one === null ? {} : { [value]: one }) }));
  return { table: made.id, name, value, ids, cells: (field = value): StoredCell[] => ids.map((id) => w.cell(made.id, id, field)) };
}

describe('changing the type of a field', () => {
  it('turns text into numbers and lists what does not fit', () => {
    const w = workshop();
    const c = column(w, 'text', {}, ['12', 'twelve', null, '7.5']);
    const double = w.field(c.table, input('Double', 'formula', { formula: 'IF({Value}, 1, 0)' }));
    const answer = w.change(c.table, c.value, input('Value', 'number', { precision: 1 }));
    expect(c.cells()).toEqual([12, null, null, 7.5]);
    expect(answer).toMatchObject({ problemCount: 1, problems: [{ recordId: c.ids[1] }] });
    expect(c.cells(double.id)).toEqual([1, 0, 0, 1]);
    expect(w.wrong()).toEqual([]);
  });
  it('makes the missing options, once per name', () => {
    const w = workshop();
    const c = column(w, 'text', {}, ['Red', 'Green', 'green', 'Green']);
    w.change(c.table, c.value, input('Value', 'singleSelect', { options: [red] }));
    const { options } = w.fieldNamed(c.table, 'Value').options as { options: { id: string; name: string }[] };
    expect(options.map((one) => one.name)).toEqual(['Red', 'Green']);
    expect(c.cells()).toEqual([red.id, options[1]!.id, options[1]!.id, options[1]!.id]);
  });
  it('keeps the first of several choices and says so', () => {
    const w = workshop();
    const c = column(w, 'multiSelect', { options: [red, blue] }, [[red.id, blue.id], [blue.id]]);
    expect(w.change(c.table, c.value, input('Value', 'singleSelect', { options: [red, blue] })).problems).toEqual([{ recordId: c.ids[0], message: expect.stringMatching(/only the first/) }]);
    expect(c.cells()).toEqual([red.id, blue.id]);
    w.change(c.table, c.value, input('Value', 'text'));
    expect(c.cells()).toEqual(['Red', 'Blue']);
  });
  it('saves nothing in a dry run, but says the same', () => {
    const w = workshop();
    const c = column(w, 'text', {}, ['12', 'twelve']);
    const before = [w.fieldNamed(c.table, 'Value'), c.cells()];
    const to = input('Amount', 'number', { precision: 0 });
    const dry = w.change(c.table, c.value, to, true);
    expect([w.fieldNamed(c.table, 'Value'), c.cells()]).toEqual(before);
    expect(w.wrong()).toEqual([]);
    expect(w.change(c.table, c.value, to)).toEqual(dry);
  });
  it('warns in the dry run about times that get lost, and keeps them in a text', () => {
    const w = workshop();
    const c = column(w, 'dateTime', { format: 'iso', hour12: false, timeZone: 'UTC' }, ['2026-12-25T14:30:15.000Z', '2026-12-26T00:00:00.000Z']);
    const lost = { problemCount: 1, problems: [{ recordId: c.ids[0], message: expect.stringMatching(/time is removed/) }] };
    expect(w.change(c.table, c.value, input('Value', 'date', { format: 'iso' }), true)).toMatchObject(lost);
    expect(w.change(c.table, c.value, input('Value', 'text')).problemCount).toBe(0);
    expect(c.cells()).toEqual(['2026-12-25 14:30:15', '2026-12-26 00:00']);
  });
  it('writes no history and leaves the revisions alone', () => {
    const w = workshop();
    const c = column(w, 'text', {}, ['12']);
    const count = () => [w.count('SELECT count(*) AS n FROM events'), w.count('SELECT sum(revision) AS n FROM records')];
    const before = count();
    w.change(c.table, c.value, input('Value', 'number', { precision: 0 }));
    expect(count()).toEqual(before);
  });
  it('converts records in the trash too, without listing them', () => {
    const w = workshop();
    const c = column(w, 'text', {}, ['12', 'twelve']);
    w.remove(c.table, ...c.ids);
    expect(w.change(c.table, c.value, input('Value', 'number', { precision: 0 })).problemCount).toBe(0);
    expect(w.count(`SELECT count(*) AS n FROM records WHERE json_extract(cells, '$.${c.value}') = 12`)).toBe(1);
    expect(w.count(`SELECT count(*) AS n FROM records WHERE json_type(cells, '$.${c.value}') = 'text'`)).toBe(0);
  });
  it('turns a formula into fixed values and back', () => {
    const w = workshop();
    const c = column(w, 'number', { precision: 0 }, [2, 3]);
    const made = w.field(c.table, input('Square', 'formula', { formula: '{Value} * {Value}' }));
    w.change(c.table, made.id, input('Square', 'number', { precision: 0 }));
    w.set(c.table, c.ids[0]!, { [c.value]: 10 });
    expect(c.cells(made.id)).toEqual([4, 9]);
    w.change(c.table, made.id, input('Square', 'formula', { formula: '{Value} * {Value}' }));
    expect(c.cells(made.id)).toEqual([100, 9]);
    expect(w.count(`SELECT count(*) AS n FROM records WHERE json_type(cells, '$.${made.id}') IS NOT NULL`)).toBe(0);
  });
  it('leaves files alone', () => {
    const w = workshop();
    const c = column(w, 'attachment', {}, [null]);
    expect(() => w.change(c.table, c.value, input('Value', 'text'))).toThrow(/files cannot/);
    expect(() => w.change(c.table, c.name, input('Name', 'attachment'))).toThrow(/files cannot/);
  });
});

describe('fewer allowed values in the same type', () => {
  it.each<[string, unknown, unknown, unknown[], unknown[], number]>([
    ['singleSelect', { options: [red, blue] }, { options: [blue] }, [red.id, blue.id], [null, blue.id], 1],
    ['multiSelect', { options: [red, blue] }, { options: [blue] }, [[red.id, blue.id], [red.id]], [[blue.id], null], 2],
    ['rating', { max: 5 }, { max: 3 }, [5, 3], [null, 3], 1],
    ['number', { precision: 0, allowNegative: true }, { precision: 0, allowNegative: false }, [-1, 1], [null, 1], 1],
  ])('%s', (type, from, to, values, left, problems) => {
    const w = workshop();
    const c = column(w, type, from, values);
    expect(w.change(c.table, c.value, input('Value', type, to)).problemCount).toBe(problems);
    expect(c.cells()).toEqual(left);
    expect(w.wrong()).toEqual([]);
  });
  it('renames an option without touching the cells', () => {
    const w = workshop();
    const c = column(w, 'singleSelect', { options: [red, blue] }, [red.id]);
    w.change(c.table, c.value, input('Value', 'singleSelect', { options: [{ ...red, name: 'Dark red' }, blue] }));
    expect(c.cells()).toEqual([red.id]);
  });
});

describe('links', () => {
  function linked(w: Workshop) {
    const people = w.table('People');
    const tasks = w.table('Tasks', input('Title', 'text'), input('Who', 'link', { tableId: people.id }));
    const [person, title, who] = [people.fieldIds[0]!, tasks.fieldIds[0]!, tasks.fieldIds[1]!];
    const [ada, bob] = ['Ada', 'Bob'].map((name) => w.add(people.id, { [person]: name })) as [Id<'record'>, Id<'record'>];
    const one = w.add(tasks.id, { [title]: 'One', [who]: [ada, bob] });
    const two = w.add(tasks.id, { [title]: 'Two', [who]: [bob] });
    return { people: people.id, tasks: tasks.id, person, title, who, back: w.fieldNamed(people.id, 'Tasks').id, ada, bob, one, two };
  }
  it('become text on both sides, and text becomes links again', () => {
    const w = workshop();
    const l = linked(w);
    w.change(l.tasks, l.who, input('Who', 'text'));
    expect([w.cell(l.tasks, l.one, l.who), w.cell(l.tasks, l.two, l.who)]).toEqual(['Ada, Bob', 'Bob']);
    expect([w.cell(l.people, l.ada, l.back), w.cell(l.people, l.bob, l.back)]).toEqual(['One', 'One, Two']);
    expect([w.schema().fields.get(l.back)?.type, w.count('SELECT count(*) AS n FROM links')]).toEqual(['longText', 0]);
    w.set(l.tasks, l.two, { [l.who]: 'Bob, Nobody' });
    const answer = w.change(l.tasks, l.who, input('Who', 'link', { tableId: l.people }));
    expect(answer.problems).toEqual([{ recordId: l.two, message: expect.stringMatching(/No single record/) }]);
    expect([w.cell(l.tasks, l.one, l.who), w.cell(l.tasks, l.two, l.who)]).toEqual([[l.ada, l.bob], [l.bob]]);
    expect(w.cell(l.people, l.bob, w.fieldNamed(l.people, 'Tasks 2').id)).toEqual([l.one, l.two]);
    expect(w.wrong()).toEqual([]);
  });
  it('keep the first one when only one is allowed, on either side', () => {
    const w = workshop();
    const l = linked(w);
    const count = w.field(l.people, input('Count', 'count', { linkFieldId: l.back, filter: null }));
    expect(w.change(l.tasks, l.who, input('Who', 'link', { tableId: l.people, single: true })).problemCount).toBe(1);
    expect([w.cell(l.tasks, l.one, l.who), w.cell(l.people, l.bob, l.back), w.cell(l.people, l.bob, count.id)]).toEqual([[l.ada], [l.two], 1]);
    expect(w.schema().fields.has(l.back)).toBe(true);
    w.set(l.tasks, l.one, { [l.who]: [l.bob] });
    w.change(l.people, l.back, input('Tasks', 'link', { tableId: l.tasks, single: true }));
    const [kept] = w.cell(l.people, l.bob, l.back) as Id<'record'>[];
    expect([l.one, l.two].map((id) => w.cell(l.tasks, id, l.who))).toEqual([l.one, l.two].map((id) => (id === kept ? [l.bob] : null)));
    expect(w.count('SELECT count(*) AS n FROM links')).toBe(1);
    expect(w.wrong()).toEqual([]);
  });
  it('to another table look for the same names there', () => {
    const w = workshop();
    const l = linked(w);
    const teams = w.table('Teams');
    const bobTeam = w.add(teams.id, { [teams.fieldIds[0]!]: 'Bob' });
    w.change(l.tasks, l.who, input('Who', 'link', { tableId: teams.id }));
    expect([w.cell(l.tasks, l.one, l.who), w.schema().fields.get(l.back)?.type]).toEqual([[bobTeam], 'longText']);
    expect(w.cell(teams.id, bobTeam, w.fieldNamed(teams.id, 'Tasks').id)).toEqual([l.one, l.two]);
    expect(w.wrong()).toEqual([]);
  });
  it('inside one table keep their direction', () => {
    const w = workshop();
    const made = w.table('Parts', input('Name', 'text'), input('Inside', 'text'));
    const [name, inside] = made.fieldIds as [FieldId, FieldId];
    const car = w.add(made.id, { [name]: 'Car' });
    const wheel = w.add(made.id, { [name]: 'Wheel', [inside]: 'Car' });
    w.change(made.id, inside, input('Inside', 'link', { tableId: made.id }));
    const back = w.fieldNamed(made.id, 'Parts').id;
    expect([w.cell(made.id, wheel, inside), w.cell(made.id, car, back), w.cell(made.id, car, inside)]).toEqual([[car], [wheel], null]);
    expect(w.wrong()).toEqual([]);
  });
});

it('takes every type to every other one', () => {
  const w = workshop();
  const other = w.table('Others');
  const [otherId, otherName] = [w.add(other.id, { [other.fieldIds[0]!]: '7' }), other.fieldIds[0]!];
  const things = w.table('Things', input('Name', 'text'), input('Number', 'number', { precision: 0 }), input('Link', 'link', { tableId: other.id }));
  const [name, number, link] = things.fieldIds as [FieldId, FieldId, FieldId];
  const record = w.add(things.id, { [name]: 'Seven', [number]: 7, [link]: [otherId] });
  w.add(things.id);
  const settings: Partial<Record<FieldType, { options: unknown; value?: unknown }>> = {
    text: { options: {}, value: '7' }, longText: { options: { rich: false }, value: '7\n8' }, number: { options: { precision: 0 }, value: 7 }, currency: { options: { symbol: '€', precision: 2 }, value: 7 },
    percent: { options: { precision: 0 }, value: 0.7 }, duration: { options: { format: 'h:mm' }, value: 420 }, rating: { options: { max: 7 }, value: 7 }, checkbox: { options: {}, value: true },
    date: { options: { format: 'iso' }, value: '2026-07-07' }, dateTime: { options: { format: 'iso', hour12: false, timeZone: null }, value: '2026-07-07T07:07:00.000Z' },
    singleSelect: { options: { options: [red] }, value: red.id }, multiSelect: { options: { options: [red, blue] }, value: [red.id, blue.id] }, singleUser: { options: {}, value: w.owner }, multiUser: { options: {}, value: [w.owner] },
    url: { options: {}, value: 'https://example.com/7' }, email: { options: {}, value: '7@example.com' }, phone: { options: {}, value: '+49 7' }, link: { options: { tableId: other.id }, value: [otherId] },
    formula: { options: { formula: '{Number} + 1' } }, lookup: { options: { linkFieldId: link, targetFieldId: otherName, filter: null } }, rollup: { options: { linkFieldId: link, targetFieldId: otherName, filter: null, formula: 'COUNTALL(values)' } },
    count: { options: { linkFieldId: link, filter: null } }, autonumber: { options: {} }, createdTime: { options: { withTime: true } }, modifiedTime: { options: { withTime: true, watchedFieldIds: null } }, createdBy: { options: {} },
    modifiedBy: { options: { watchedFieldIds: [name] } }, button: { options: { label: 'Go', color: 'blue', automationId: null } },
  };
  const types = FIELD_TYPES.filter((type) => type !== 'attachment');
  expect(types.filter((type) => !settings[type])).toEqual([]);
  const failed: string[] = [];
  for (const from of types) for (const to of types) {
    if (from === to) continue;
    try {
      const { id } = w.field(things.id, input('Moving', from, settings[from]!.options));
      if (settings[from]!.value !== undefined) w.set(things.id, record, { [id]: settings[from]!.value });
      w.change(things.id, id, input('Moving', to, settings[to]!.options));
      const wrong = w.wrong();
      if (wrong.length > 0) failed.push(`${from} to ${to}: ${wrong[0]}`);
      w.removeField(things.id, id);
      // Every check of access reads the deleted ones too, and here there would be hundreds.
      w.db.exec('DELETE FROM fields WHERE deleted_at IS NOT NULL');
      // Texts left by former links would pile up.
      for (const field of w.schema().tables.get(other.id)!.fields) if (field.type === 'longText') w.removeField(other.id, field.id);
    } catch (error) { failed.push(`${from} to ${to}: ${String(error)}`); w.schema().tables.get(things.id)!.fields.filter((field) => field.name === 'Moving').forEach((field) => w.removeField(things.id, field.id)); }
  }
  expect(failed).toEqual([]);
}, 60_000);
