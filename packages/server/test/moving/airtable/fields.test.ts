import { FIELD_OPTIONS, FIELD_TYPES } from '@toastable/shared';
import { describe, expect, it } from 'vitest';
import { Leftovers } from '../../../src/data/moving/parcel/left.ts';
import { choicesOf } from '../../../src/moving/airtable/fields/choices.ts';
import { planTables } from '../../../src/moving/airtable/plan.ts';
import { readRecord } from '../../../src/moving/airtable/records/cells.ts';
import { at, listAt, textAt } from '../../../src/moving/airtable/loose.ts';
import { People } from '../../../src/moving/airtable/records/people.ts';
import { tablesIn } from '../../../src/moving/airtable/schema.ts';
import { id, T } from './base.ts';

/** The types that Airtable names, with the type here. Both by hand. */
const TYPES: Record<string, string> = {
  singleLineText: 'text', email: 'email', url: 'url', multilineText: 'longText', number: 'number', percent: 'percent', currency: 'currency', singleSelect: 'singleSelect', multipleSelects: 'multiSelect',
  singleCollaborator: 'singleUser', multipleCollaborators: 'multiUser', multipleRecordLinks: 'longText', date: 'date', dateTime: 'dateTime', phoneNumber: 'phone', multipleAttachments: 'attachment', checkbox: 'checkbox',
  formula: 'longText', createdTime: 'createdTime', rollup: 'longText', count: 'longText', lookup: 'longText', multipleLookupValues: 'longText', autoNumber: 'autonumber', barcode: 'text', rating: 'rating', richText: 'longText',
  duration: 'duration', lastModifiedTime: 'modifiedTime', button: 'button', createdBy: 'createdBy', lastModifiedBy: 'modifiedBy', externalSyncSource: 'singleSelect', aiText: 'longText', somethingNew: 'longText',
};
function planned(fields: object[]) {
  const left = new Leftovers();
  const [table] = planTables(tablesIn({ tables: [{ id: T.projects, name: 'P', primaryFieldId: id('fld', 'One'), fields, views: [] }] }, left)!, 'Europe/Berlin', left);
  return { fields: table?.fields ?? [], left: left.entries };
}
const one = (type: string, options?: object) => { const { fields: [field], left } = planned([{ id: id('fld', 'One'), name: 'One', type, options }]); return { field: field?.field, options: field?.field.options as any, left, planned: field! }; };

describe('types', () => {
  it.each(Object.entries(TYPES))('%s without any options is a valid %s', (there, here) => {
    const { field } = one(there);
    expect(field?.type).toBe(here);
    expect(FIELD_TYPES).toContain(field!.type);
    const checked = FIELD_OPTIONS[field!.type].safeParse(field!.options);
    expect(checked.success, JSON.stringify(checked.error?.issues)).toBe(true);
  });
  it.each<[string, object, object]>([
    ['number', { precision: 8 }, { precision: 8 }], ['number', { precision: 99 }, { precision: 8 }], ['number', { precision: -1 }, { precision: 0 }], ['currency', { precision: 0, symbol: 'CHF' }, { precision: 0, symbol: 'CHF' }],
    ['rating', { max: 10 }, { max: 10 }], ['rating', { max: 100 }, { max: 10 }], ['duration', { durationFormat: 'h:mm' }, { format: 'h:mm' }],
    ['date', { dateFormat: { name: 'us' } }, { format: 'us' }], ['date', { dateFormat: { name: 'friendly' } }, { format: 'friendly' }], ['date', { dateFormat: { name: 'local' } }, { format: 'local' }],
    ['dateTime', { dateFormat: { name: 'iso' }, timeFormat: { name: '12hour' }, timeZone: 'utc' }, { format: 'iso', hour12: true, timeZone: 'UTC' }], ['dateTime', { timeZone: 'client' }, { timeZone: null }],
    ['createdTime', { result: { type: 'date' } }, { withTime: false }], ['createdTime', { result: { type: 'dateTime' } }, { withTime: true }],
    ['createdTime', { result: { type: 'dateTime', options: { timeZone: 'Asia/Kolkata' } } }, { withTime: true, timeZone: 'Asia/Kolkata' }], ['lastModifiedTime', { result: { type: 'dateTime', options: { timeZone: 'client' } } }, { withTime: true, timeZone: null }],
  ])('%s with %j', (type, there, here) => {
    const { options, field } = one(type, there);
    expect(options).toMatchObject(here);
    expect(FIELD_OPTIONS[field!.type].safeParse(options).success).toBe(true);
  });
  it.each([['dateTime', { timeZone: 'client' }], ['createdTime', { result: { type: 'dateTime', options: { timeZone: 'client' } } }], ['lastModifiedTime', { result: { type: 'dateTime', options: { timeZone: 'client' } } }]])('%s that showed everybody their own time is named', (type, there) => {
    const said = (options: object) => one(type, options).left.filter(({ where }) => where === 'P / One').map(({ how, why }) => [how, why]);
    expect(said(there)).toEqual([['changed', expect.stringContaining('the time zone that was chosen for the base')]]);
    expect(said(JSON.parse(JSON.stringify(there).replace('client', 'Europe/Berlin')))).toEqual([]);
  });
  it('a second count of records is a number, and the first one gives the numbers', () => {
    const { fields } = planned([{ id: id('fld', 'One'), name: 'A', type: 'autoNumber' }, { id: id('fld', 'Two'), name: 'B', type: 'autoNumber' }]);
    expect(fields.map(({ field, reads }) => [field.type, reads.how])).toEqual([['autonumber', 'recordNumber'], ['number', 'number']]);
  });
  it('more fields than a table takes: the rest is said', () => {
    const { fields, left } = planned(Array.from({ length: 1003 }, (_, index) => ({ id: id('fld', `N${index}x`), name: `N${index}`, type: 'singleLineText' })));
    expect(fields).toHaveLength(1000);
    expect(left.filter(({ what }) => what === 'field')).toMatchObject([{ how: 'missing', count: 3, original: '["N1000","N1001","N1002"]' }]);
  });
  it('options: colours by their hue, order kept, names that are the same here get a number', () => {
    const choices = choicesOf({ choices: [['Open', 'cyanDark1'], ['open', 'grayLight2'], ['', 'nothing'], ['Zero', undefined]].map(([name, color], index) => ({ id: id('sel', `C${index}`), name, color })) })!;
    expect(choices.options.map(({ name, color }) => [name, color])).toEqual([['Open', 'teal'], ['open 2', 'gray'], ['Option', 'gray'], ['Zero', 'gray']]);
    expect(choices.ids.get('open')).toBe(choices.options[1]!.id);
    expect(one('singleSelect', { choices: Array.from({ length: 2001 }, (_, index) => ({ id: id('sel', `M${index}x`), name: `M${index}` })) }).field?.type).toBe('longText');
  });
});

describe('cells', () => {
  const read = (type: string, value: unknown, options?: object): { cell: unknown; shown: unknown; lost: number } => {
    const field = one(type, options).planned;
    let lost = 0;
    const { record } = readRecord({ id: id('rec', 'One'), createdTime: 'x', fields: { [field.there.id]: value }, comments: 0 }, [field], { people: new People(), readAt: '2026-12-14T09:00:00.000Z', lose: () => { lost += 1; } });
    return { cell: record.cells[field.field.id], shown: record.shown, lost };
  };
  it.each<[string, unknown, unknown, object?]>([
    ['singleLineText', 'x', 'x'], ['number', 0, 0], ['checkbox', true, true], ['date', '2026-02-28', '2026-02-28'], ['dateTime', '2026-02-28T10:00:00.000Z', '2026-02-28T10:00:00.000Z'],
    ['barcode', { text: '4001', type: 'ean13' }, '4001'], ['aiText', { state: 'generated', value: 'Text', isStale: true }, 'Text'], ['aiText', { state: 'error', value: null, errorType: 'x' }, undefined], ['aiText', { state: 'empty', value: null }, undefined],
    ['formula', { specialValue: 'NaN' }, '#ERROR', { isValid: false }], ['formula', { error: '#ERROR!' }, '#ERROR', { isValid: false }], ['formula', 3.5, '3.5', { isValid: false }], ['lookup', ['a', ['b', 2]], 'a, b, 2', { isValid: false }],
    ['lookup', [{ id: 'usr', email: 'a@example.com', name: 'Ada' }, { id: 'att', url: 'https://example.com', filename: 'a.txt' }], 'Ada, a.txt', { isValid: false }],
  ])('%s: %j', (type, there, here, options) => { expect(read(type, there, options)).toMatchObject({ cell: here, lost: 0 }); });
  it.each<[string, unknown]>([['singleLineText', 7], ['number', '7'], ['number', { specialValue: 'NaN' }], ['checkbox', 'yes'], ['date', 5], ['dateTime', 'soon'], ['dateTime', '-271821-04-20T00:00:00.000Z'], ['singleSelect', 'Not there'], ['singleSelect', '__proto__'], ['singleCollaborator', 'x'], ['multipleAttachments', [{ id: 'a' }]], ['autoNumber', -1]])(
    '%s takes no %j, and that is said', (type, value) => { expect(read(type, value)).toMatchObject({ cell: undefined, lost: 1 }); });
  it.each([null, undefined])('%s is empty', (value) => { expect(read('singleLineText', value)).toMatchObject({ cell: undefined, lost: 0 }); });
});

it('names that every object has are nothing in an answer', () => {
  const answer = JSON.parse('{"a":{"constructor":"mine","__proto__":[1]}}') as unknown;
  expect([at({}, 'constructor'), at({}, '__proto__'), textAt({}, 'constructor', 'name'), at([], 'length'), at('text', 'length')]).toEqual([undefined, undefined, undefined, undefined, undefined]);
  expect([textAt(answer, 'a', 'constructor'), listAt(answer, 'a', '__proto__')]).toEqual(['mine', [1]]);
});
