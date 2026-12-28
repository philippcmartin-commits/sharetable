import { cellText, dayIn, finderFor, listRecordsSchema, newId } from '@sharetable/shared';
import type { CellContext, Field, StoredCell } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { listRecords } from '../../src/data/query/list.ts';
import { p, tables } from '../records/fixture.ts';
import { notSecret, person, world } from './fixture.ts';

const field = (type: string, options: object = {}): Field => ({ id: newId('field'), tableId: newId('table'), name: type, description: '', type, options }) as unknown as Field;
const known = new Map<string, Field>();
const context = { timeZone: 'Europe/Berlin', field: (id: string) => known.get(id), user: () => null, linkName: () => 'Name', file: () => null } as unknown as CellContext;
const finds = (one: Field, cell: StoredCell, text: string, place?: string): boolean => finderFor(one, text.toLowerCase(), place, context)?.(cell) ?? false;
const euros = field('currency', { precision: 2, symbol: '€' });
const day = field('date', { format: 'local' });
const friendly = field('date', { format: 'friendly' });
const at = field('dateTime', { format: 'local', hour12: false, timeZone: null });

describe('a search as whoever searches reads it', () => {
  it.each<[string, Field, StoredCell, string[], string[]]>([
    ['de', euros, 9180.5, ['9.180,50', '9.180', '180,5', '9.180,50 €', '9.180,50\u00a0€', '9180.5', '9180'], ['9,180.50', '9.181', '9.180.50']],
    ['en-GB', euros, 9180.5, ['9,180.50', '€9,180', '9180.50'], ['9.180,50', '9,181']],
    ['fr', euros, 9180.5, ['9 180,50', '9\u202f180,50', '180,50 €'], ['9.180,50']],
    ['de', euros, -5, ['-5,00', '5.00'], ['5,01']],
    ['de', field('percent', { precision: 1 }), 0.256, ['25,6', '25,6 %', '25.6%'], ['2,56']],
    ['de', field('count'), 12345, ['12.345', '12345'], ['12,345']],
    ['de', field('formula', { formula: '1', result: 'number', timeZone: 'UTC' }), 1234.5 + 0.1 + 0.2, ['1.234,8', '1234.8'], ['1,234.8']],
    ['de', field('formula', { formula: '1', result: 'number', timeZone: 'UTC' }), 2 / 3, ['0,6666666667'], ['0,67']],
    ['de', day, '2026-04-19', ['19.04.2026', '19.04.', '.04.2026', '2026-04-19'], ['19.4.2026', '04/19/2026', '20.04.2026']],
    ['en-GB', day, '2026-04-19', ['19 Apr 2026', 'apr 2026'], ['19.04.2026', 'may 2026']],
    ['en-US', day, '2026-04-19', ['Apr 19, 2026'], ['19 Apr']],
    ['de', friendly, '2026-03-05', ['5. März 2026', 'märz', 'March 5, 2026'], ['5. Mai 2026']],
    ['fr', friendly, '2026-08-05', ['5 août 2026'], ['5 avril']],
    // The day of the base, not of UTC.
    ['de', at, '2026-04-19T22:30:00.000Z', ['20.04.2026 00:30', '20.04.2026'], ['19.04.2026']],
    ['de', field('createdTime', { withTime: false }), '2026-04-19T22:30:00.000Z', ['20.04.2026'], ['19.04.2026']],
  ])('%s %o', (place, one, cell, found, missed) => {
    expect(found.filter((text) => !finds(one, cell, text, place))).toEqual([]);
    expect(missed.filter((text) => finds(one, cell, text, place))).toEqual([]);
  });
  it('is only for screens: without a place it finds what the API writes', () => {
    expect([finds(euros, 9180.5, '9.180,50'), finds(euros, 9180.5, '9,180.50'), finds(euros, 9180.5, '9180.50')]).toEqual([false, false, true]);
  });
  it('looks through every value of a lookup', () => {
    known.set(euros.id, euros);
    const lookup = field('lookup', { linkFieldId: newId('field'), targetFieldId: euros.id });
    const cell = [5, 9180.5].map((value) => ({ recordId: newId('record'), value })) as unknown as StoredCell;
    expect(['9.180,50', '5,00', '5,00 €, 9.180'].map((text) => finds(lookup, cell, text, 'de'))).toEqual([true, true, true]);
  });
  it('writes out no number and no date for a word, but every date for a month', () => {
    for (const place of ['de', 'en-GB', 'fr']) for (const one of [euros, day, at, field('number', { precision: 2 })]) expect(finderFor(one, 'harbour', place, context), `${place} ${one.type}`).toBeNull();
    for (let month = 1; month <= 12; month += 1) for (const place of ['de', 'en-GB', 'en-US', 'fr']) {
      const value = `2026-${String(month).padStart(2, '0')}-07`;
      for (const [one, format] of [[day, 'local'], [friendly, 'friendly']] as const) {
        const text = dayIn(place, value, format).toLowerCase();
        for (let from = 0; from < text.length; from += 1) for (const length of [3, 7, 20]) expect(finds(one, value, text.slice(from, from + length).trim(), place), `${place} ${text} ${from} ${length}`).toBe(true);
      }
    }
  });
  it('finds what it found before, whatever the place', () => {
    for (const [one, cell] of [[euros, 1234.56], [day, '2026-04-19'], [friendly, '2026-04-19'], [at, '2026-04-19T22:30:00.000Z']] as const) {
      const text = cellText(one, cell, context);
      for (let from = 0; from < text.length; from += 1) expect(finds(one, cell, text.slice(from, from + 6).trim(), 'de'), text).toBe(true);
    }
  });
});
it('a list belongs to the place it was opened for, and what is hidden stays so', async () => {
  const w = world();
  w.create(tables.projects, { [p.name]: 'Roof', [p.budget]: 9180 }, { [p.name]: 'secret', [p.budget]: 9180 });
  const list = (who: ReturnType<typeof person>, more: object) => listRecords(w.reads, who, tables.projects, listRecordsSchema.parse({ search: '9.180', ...more }));
  const limited = person({ rows: notSecret });
  const { head } = await list(limited, { place: 'de' });
  expect([head?.count, (await list(limited, {})).head?.count, (await list(person(), { place: 'de' })).head?.count]).toEqual([1, 0, 2]);
  await expect(list(limited, { place: 'en-GB', list: head?.list })).rejects.toMatchObject({ path: ['list'] });
  await expect(list(person({ fields: { [p.budget]: 'hidden' } }), { place: 'de' }).then((answer) => answer.head?.count)).resolves.toBe(0);
  for (const place of ['de_DE', 'x', 'de-DE-u-co-phonebk', '']) expect(listRecordsSchema.safeParse({ place }).success, place).toBe(false);
});
