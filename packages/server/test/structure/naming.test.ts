import { FIELD_TYPES, NAMING_TYPES } from '@sharetable/shared';
import type { FieldType, Id, RecordEvent } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { inLanguage } from '../../src/language/inLanguage.ts';
import * as structure from '../../src/data/structure/index.ts';
import { input, workshop } from './workshop.ts';
import type { Workshop } from './workshop.ts';

type FieldId = Id<'field'>; type TableId = Id<'table'>;
const name = (w: Workshop, table: TableId, primaryFieldId: FieldId) => structure.updateTable(w.context, w.as(), w.base.id, table, { primaryFieldId });
const status = (first: string) => input('Status', 'singleSelect', { options: [{ id: 'selAAAAAAAAAAAAAA', name: first, color: 'red' }] });

/** A row of tables, each named by a formula that shows its link to the one before. The first one is named after an option. */
function chain(w: Workshop, length: number) {
  const first = w.table('Table 0', input('Own', 'text'), status('Old'));
  const tables = [first.id];
  const names = [w.field(first.id, input('Name', 'formula', { formula: '"0 " & {Status}' })).id];
  name(w, first.id, names[0]!);
  const records = [w.add(first.id, { [first.fieldIds[1]!]: 'selAAAAAAAAAAAAAA' })];
  for (let index = 1; index < length; index += 1) {
    const made = w.table(`Table ${index}`, input('Own', 'text'), input('Before', 'link', { tableId: tables[index - 1] }));
    names.push(w.field(made.id, input('Name', 'formula', { formula: `"${index} " & {Before}` })).id);
    name(w, made.id, names[index]!);
    records.push(w.add(made.id, { [made.fieldIds[1]!]: [records[index - 1]] }));
    tables.push(made.id);
  }
  return { tables, names, records, status: first.fieldIds[1]!, last: () => w.cell(tables.at(-1)!, records.at(-1)!, names.at(-1)!) };
}

describe('the field that names records', () => {
  const settings: Partial<Record<FieldType, unknown>> = {
    rating: { max: 5 }, singleSelect: { options: [] }, multiSelect: { options: [] }, modifiedBy: { watchedFieldIds: null }, button: { label: 'Go', color: 'blue', automationId: null },
  };
  it('is never one that shows something from elsewhere, whichever way it is chosen', () => {
    const w = workshop();
    const other = w.table('Others');
    const things = w.table('Things', input('Name', 'text'), input('Link', 'link', { tableId: other.id }));
    const [title, link] = things.fieldIds as [FieldId, FieldId];
    const more = { linkFieldId: link, targetFieldId: other.fieldIds[0]!, filter: null };
    Object.assign(settings, { link: { tableId: other.id }, lookup: more, rollup: { ...more, formula: 'SUM(values)' }, count: { linkFieldId: link, filter: null } });
    const refused = FIELD_TYPES.filter((type) => !NAMING_TYPES.has(type));
    expect(refused).toEqual(expect.arrayContaining(['link', 'lookup', 'singleSelect', 'singleUser', 'createdBy', 'attachment', 'count', 'rollup']));
    for (const type of refused) {
      const field = input('Other', type, settings[type]);
      expect(() => w.table('New', field), type).toThrow(/needs a type with a text of its own/);
      const { id } = w.field(things.id, field);
      expect(() => name(w, things.id, id), type).toThrow(/no text of its own/);
      w.removeField(things.id, id);
      expect(() => w.change(things.id, title, input('Name', type, settings[type])), type).toThrow(type === 'attachment' ? /files cannot/ : /needs a type with a text of its own/);
    }
    expect(w.schema().tables.get(things.id)?.primaryFieldId).toBe(title);
  });
  it('may be a formula, but none that needs its own result over a link', () => {
    const w = workshop();
    const parts = w.table('Parts', input('Own', 'text'), input('Inside', 'text'));
    w.field(parts.id, input('Of', 'link', { tableId: parts.id }));
    const [own, long] = [parts.fieldIds[0]!, w.field(parts.id, input('Long', 'formula', { formula: '{Own} & " of " & {Of}' })).id];
    const car = w.add(parts.id, { [own]: 'Car' });
    const wheel = w.add(parts.id, { [own]: 'Wheel', [w.fieldNamed(parts.id, 'Of').id]: [car] });
    expect(() => name(w, parts.id, long)).toThrow(/need this one again/);
    expect([w.schema().tables.get(parts.id)?.primaryFieldId, w.cell(parts.id, wheel, long)]).toEqual([own, 'Wheel of Car']);

    const both = chain(w, 2);
    const back = w.fieldNamed(both.tables[0]!, 'Table 1').id;
    const round = w.field(both.tables[0]!, input('Round', 'formula', { formula: `{Status} & {${back}}` })).id;
    expect(() => name(w, both.tables[0]!, round)).toThrow(/need this one again/);
    expect([both.last(), w.wrong()]).toEqual(['1 0 Old', []]);
  });
  it('is no formula with an error', () => {
    const w = workshop();
    const table = w.table('Things', input('Name', 'text'), input('Extra', 'text'), input('Long', 'formula', { formula: '{Name} & {Extra}' }));
    w.removeField(table.id, table.fieldIds[1]!);
    expect(() => name(w, table.id, table.fieldIds[2]!)).toThrow(/has an error/);
  });
  it('can end up in a circle through the trash. Then its formula says so, and another naming field repairs it', () => {
    const w = workshop();
    const { tables: [a, b], names: [, long], records, last } = chain(w, 2) as unknown as { tables: [TableId, TableId]; names: [FieldId, FieldId]; records: Id<'record'>[]; last: () => unknown };
    const [own, link, back] = [w.fieldNamed(a, 'Own').id, w.fieldNamed(b, 'Before').id, w.fieldNamed(a, 'Table 1').id];
    const seen = w.field(a, input('Seen', 'lookup', { linkFieldId: back, targetFieldId: long, filter: null })).id;
    const round = w.field(a, input('Round', 'formula', { formula: '{Own} & {Seen}' })).id;
    w.set(a, records[0]!, { [own]: 'x' });
    w.removeField(b, link);
    name(w, a, round);
    expect(structure.restore(w.context, w.as(), w.base.id, link)).toMatchObject({ name: 'Before' });
    expect([w.cell(a, records[0]!, round), last()]).toEqual([expect.objectContaining({ error: 'CIRCULAR' }), expect.objectContaining({ error: 'CIRCULAR' })]);
    expect(w.wrong()).toEqual([]);
    name(w, a, own);
    expect([w.cell(a, records[0]!, seen), w.cell(a, records[0]!, round), last(), w.wrong()]).toEqual([[{ recordId: records[1], value: '1 x' }], 'x1 x', '1 x', []]);
  });
});

describe('a new name several links away', () => {
  it('is worked out everywhere after an option got another name', () => {
    const w = workshop();
    const c = chain(w, 4);
    expect(c.last()).toBe('3 2 1 0 Old');
    w.change(c.tables[0]!, c.status, status('New'));
    expect([c.last(), w.wrong()]).toEqual(['3 2 1 0 New', []]);
  });
  it('is an event for every record that shows it', () => {
    const w = workshop();
    const c = chain(w, 3);
    // Shows the name of the last one as a link, and has nothing else that depends on it.
    const end = w.table('End', input('Name', 'text'), input('To', 'link', { tableId: c.tables[2] }));
    const far = w.table('Far', input('Name', 'text'), input('To', 'link', { tableId: end.id }));
    w.field(far.id, input('Seen', 'lookup', { linkFieldId: far.fieldIds[1]!, targetFieldId: end.fieldIds[1]!, filter: null }));
    const record = w.add(end.id, { [end.fieldIds[1]!]: [c.records[2]] });
    const further = w.add(far.id, { [far.fieldIds[1]!]: [record] });
    const events: RecordEvent[] = [];
    w.store.onCommit((commit) => events.push(...commit.events));
    w.set(c.tables[0]!, c.records[0]!, { [c.status]: null });
    expect(events.map((event) => [event.kind, event.recordId])).toEqual([...c.records.map((id) => ['recordUpdated', id]), ['linkedNameChanged', record], ['linkedNameChanged', further]]);
  });
});
it('the first view of a new table is called in the language of whoever makes it', () => {
  const shop = workshop();
  const [english, german] = [shop.table('One'), inLanguage('de', () => shop.table('Two'))];
  const { tables } = structure.readBase(shop.context, shop.as(), shop.base.id);
  expect([english, german].map(({ id }) => tables.find((one) => one.id === id)?.views.map(({ name }) => name))).toEqual([['All records'], ['Alle Datensätze']]);
});
