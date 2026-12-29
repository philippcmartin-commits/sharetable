import { describe, expect, it } from 'vitest';
import type { FieldType, ScriptField, ScriptTable } from '../../shared/src/index.ts';
import { FIELD_OPTIONS, FIELD_TYPES, READ_ONLY_TYPES } from '../../shared/src/index.ts';
import { around, isComputed, publicType } from '../src/inside/model/fieldTypes.ts';
import { STATES, id } from './support/data.ts';

const field = (name: string, type: FieldType, options: unknown = {}): ScriptField => ({ id: id('fld', name) as `fld${string}`, name, description: '', type, options });
const [LINK, NUMBER, STATE] = [id('fld', 'Link'), id('fld', 'Number'), id('fld', 'State')];
const DATE = { dateFormat: { name: 'iso', format: 'YYYY-MM-DD' } };
const TIME = { ...DATE, timeFormat: { name: '24hour', format: 'HH:mm' }, timeZone: 'Asia/Tokyo' };
const calculated = { filter: null, linkFieldId: LINK, targetFieldId: NUMBER };

/** Without an entry for a new type this does not compile. */
const EXPECTED: { [T in FieldType]: [options: unknown, type: string, options: unknown] } = {
  text: [{}, 'singleLineText', null],
  longText: [{ rich: false }, 'multilineText', null],
  number: [{ precision: 2, allowNegative: true }, 'number', { precision: 2 }],
  currency: [{ precision: 2, symbol: '€' }, 'currency', { precision: 2, symbol: '€' }],
  percent: [{ precision: 0 }, 'percent', { precision: 0 }],
  duration: [{ format: 'h:mm:ss' }, 'duration', { durationFormat: 'h:mm:ss' }],
  rating: [{ max: 5 }, 'rating', { max: 5 }],
  checkbox: [{}, 'checkbox', null],
  singleSelect: [{ options: STATES }, 'singleSelect', { choices: STATES }],
  multiSelect: [{ options: STATES }, 'multipleSelects', { choices: STATES }],
  date: [{ format: 'european' }, 'date', { dateFormat: { name: 'european', format: 'D/M/YYYY' } }],
  dateTime: [{ format: 'friendly', hour12: true, timeZone: 'Europe/Berlin' }, 'dateTime',
    { dateFormat: { name: 'friendly', format: 'LL' }, timeFormat: { name: '12hour', format: 'h:mma' }, timeZone: 'Europe/Berlin' }],
  singleUser: [{ notify: true }, 'singleCollaborator', null],
  multiUser: [{ notify: true }, 'multipleCollaborators', null],
  attachment: [{}, 'multipleAttachments', null],
  url: [{}, 'url', null],
  email: [{}, 'email', null],
  phone: [{}, 'phoneNumber', null],
  link: [{ tableId: id('tbl', 'Other'), reverseFieldId: NUMBER, side: 'from', single: true }, 'multipleRecordLinks',
    { linkedTableId: id('tbl', 'Other'), inverseLinkFieldId: NUMBER, prefersSingleRecordLink: true, isReversed: false }],
  lookup: [{ ...calculated }, 'multipleLookupValues', { recordLinkFieldId: LINK, fieldIdInLinkedTable: NUMBER, isValid: true, result: { type: 'number', options: { precision: 1 } } }],
  rollup: [{ ...calculated, formula: 'SUM(values)', result: 'number', timeZone: 'UTC', format: { type: 'currency', options: { precision: 2, symbol: '$' } } }, 'rollup',
    { recordLinkFieldId: LINK, fieldIdInLinkedTable: NUMBER, isValid: true, referencedFieldIds: [LINK], result: { type: 'currency', options: { precision: 2, symbol: '$' } } }],
  count: [{ linkFieldId: LINK, filter: null }, 'count', { recordLinkFieldId: LINK, isValid: true, result: { type: 'number', options: { precision: 0 } } }],
  formula: [{ formula: `{${NUMBER}} & {${STATE}} & {${NUMBER}}`, result: 'text', timeZone: 'UTC' }, 'formula',
    { isValid: true, referencedFieldIds: [NUMBER, STATE], result: { type: 'singleLineText', options: null } }],
  autonumber: [{}, 'autoNumber', null],
  button: [{ label: 'Go', color: 'blue', automationId: null }, 'button', null],
  createdTime: [{ withTime: true }, 'createdTime', { result: { type: 'dateTime', options: TIME } }],
  modifiedTime: [{ withTime: false, watchedFieldIds: [STATE] }, 'lastModifiedTime', { isValid: true, referencedFieldIds: [STATE], result: { type: 'date', options: DATE } }],
  createdBy: [{}, 'createdBy', null],
  modifiedBy: [{ watchedFieldIds: null }, 'lastModifiedBy', null],
};
const others = around([{ fields: [field('Link', 'link'), field('Number', 'number', { precision: 1 }), field('State', 'singleSelect', { options: STATES }),
  field('Through', 'lookup', calculated), field('Broken', 'lookup', { ...calculated, targetFieldId: 'fldGone' }), field('Round', 'lookup', { ...calculated, targetFieldId: id('fld', 'Round') })] } as ScriptTable], 'Asia/Tokyo');

describe('every type', () => {
  it.each(FIELD_TYPES)('%s', (type) => {
    const [options, name, translated] = EXPECTED[type];
    // The example must be what the server stores, or the test shows nothing.
    if (type !== 'link' && type !== 'lookup' && type !== 'rollup' && type !== 'count' && type !== 'modifiedTime' && type !== 'singleSelect' && type !== 'multiSelect') {
      expect(FIELD_OPTIONS[type].safeParse(options).success).toBe(true);
    }
    expect(publicType(field('It', type, options), others)).toEqual({ type: name, options: translated });
    expect(isComputed(type)).toBe(READ_ONLY_TYPES.has(type));
  });
});

const formula = (options: object) => publicType(field('It', 'formula', { formula: '1', timeZone: 'Europe/Berlin', ...options }), others).options?.['result'];
it('results of formulas look like fields: by their format, if it fits', () => {
  expect(formula({ result: 'number' })).toEqual({ type: 'number', options: { precision: 8 } });
  expect(formula({ result: 'number', format: { type: 'duration', options: { format: 'h:mm' } } })).toEqual({ type: 'duration', options: { durationFormat: 'h:mm' } });
  // The formula gave a number once and kept its format.
  expect(formula({ result: 'text', format: { type: 'number', options: { precision: 1 } } })).toEqual({ type: 'singleLineText', options: null });
  expect(formula({ result: 'checkbox' })).toEqual({ type: 'checkbox', options: null });
  expect(formula({ result: 'date', format: { type: 'date', options: { format: 'us' } } })).toEqual({ type: 'date', options: { dateFormat: { name: 'us', format: 'M/D/YYYY' } } });
  expect(formula({ result: 'dateTime' })).toEqual({ type: 'dateTime', options: { ...TIME, timeZone: 'Europe/Berlin' } });
});
it('a moment names the zone its field has chosen, and otherwise that of the base', () => {
  const zone = (type: 'createdTime' | 'modifiedTime', options: object) => (publicType(field('It', type, options), others).options?.['result'] as { options: { timeZone?: string } }).options.timeZone;
  expect([zone('createdTime', { withTime: true, timeZone: 'Asia/Kolkata' }), zone('modifiedTime', { withTime: true, watchedFieldIds: null, timeZone: 'UTC' })]).toEqual(['Asia/Kolkata', 'UTC']);
  expect(zone('createdTime', { withTime: true, timeZone: null })).toBe('Asia/Tokyo');
});
it('a lookup shows the type at the end of the chain, and says when something is missing', () => {
  const lookup = (target: string, link = LINK) => publicType(field('It', 'lookup', { linkFieldId: link, targetFieldId: target, filter: null }), others).options;
  expect(lookup(id('fld', 'Through'))).toMatchObject({ isValid: true, result: { type: 'number' } });
  for (const broken of [lookup('fldGone'), lookup(id('fld', 'Broken')), lookup(id('fld', 'Round')), lookup(NUMBER, 'fldGone')]) expect(broken).toMatchObject({ isValid: false, result: null });
  expect(publicType(field('It', 'formula', { formula: '{fldGone0000000000}', result: 'text', timeZone: 'UTC' }), others).options).toMatchObject({ isValid: false, result: null });
  expect(publicType(field('It', 'longText', { rich: true }), others).type).toBe('richText');
  expect(publicType(field('It', 'link', { tableId: 'tblX', reverseFieldId: null, single: false }), others).options).toEqual({ linkedTableId: 'tblX', prefersSingleRecordLink: false, isReversed: false });
});
