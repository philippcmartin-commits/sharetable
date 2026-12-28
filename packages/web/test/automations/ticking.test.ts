import { describe, expect, it } from 'vitest';
import type { BaseDescription, Id } from '@sharetable/shared';
import { tickingFields } from '../../src/automations/settings/ticking.ts';

const field = (tableId: string, id: string, type: string, options: object = {}) => ({ id, tableId, name: id, type, options });
const formula = (id: string, text: string, tableId = 'tblA') => field(tableId, id, 'formula', { formula: text });
const ticking = (...fields: ReturnType<typeof field>[]): string[] => tickingFields({ tables: ['tblA', 'tblB'].map((id) => ({ id, name: id, views: [],
  fields: fields.filter(({ tableId }) => tableId === id) })) } as unknown as BaseDescription, 'tblA' as Id<'table'>).map(({ id }) => id);

describe('fields that change with the time', () => {
  it('finds every function that asks for the current time, however it is written', () => {
    expect(ticking(formula('Now', 'NOW()'), formula('Small', 'YEAR(now ())'), formula('From', 'FROMNOW({Due})'), formula('To', 'TONOW({Due})'))).toEqual(['Now', 'Small', 'From', 'To']);
  });
  it('leaves out the day, texts, and fields that are only called like that', () => {
    expect(ticking(formula('Day', 'TODAY()'), formula('Text', '"NOW()" & \'NOW()\''), formula('Named', '{NOW()}'), formula('Escaped', '"a \\" NOW()"'), formula('Other', 'KNOW()'))).toEqual([]);
  });
  it('follows formulas, lookups and rollups, also through another table and in a circle', () => {
    expect(ticking(
      formula('Age', 'NOW()', 'tblB'), field('tblA', 'Link', 'link', { tableId: 'tblB', reverseFieldId: null }),
      field('tblA', 'Seen', 'lookup', { linkFieldId: 'Link', targetFieldId: 'Age', filter: null }),
      field('tblA', 'Sum', 'rollup', { linkFieldId: 'Link', targetFieldId: 'Title', formula: 'IF(NOW() > 0, SUM(values))', filter: null }),
      formula('Again', '{Seen} & {Round}'), formula('Round', '{Again}'), formula('Still', '{Title}'), field('tblA', 'Title', 'text'),
    )).toEqual(['Seen', 'Sum', 'Again', 'Round']);
  });
});
