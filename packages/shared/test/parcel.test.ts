import { expect, it } from 'vitest';
import { parcelFileSchema, parcelRecordSchema, parcelSchema } from '../src/moving/parcel.ts';

const at = '2027-03-01T10:00:00.000Z';
const id = (prefix: string, name: string): string => `${prefix}${name.padEnd(14, 'x')}`;
const table = { id: id('tbl', 'Projects'), name: 'Projects', primaryFieldId: id('fld', 'Title'), fields: [{ id: id('fld', 'Title'), name: 'Title', type: 'text', options: {} }], views: [], records: 1 };
const parcel = { format: 'sharetable-parcel', version: 1, from: { program: 'Invented', id: null, readAt: at }, base: { name: 'Print shop', timeZone: 'Europe/Berlin' },
  people: [], tables: [table], automations: [], interfaces: [], left: [] };

it('takes a small base, and refuses another version, unknown keys and fields of an unknown type', () => {
  expect(parcelSchema.parse(parcel).tables[0]).toMatchObject({ description: '', nextNumber: null });
  for (const wrong of [{ version: 2 }, { extra: 1 }, { tables: [{ ...table, fields: [{ ...table.fields[0], type: 'hologram' }] }] }, { tables: [{ ...table, fields: [] }] }]) {
    expect(parcelSchema.safeParse({ ...parcel, ...wrong }).success).toBe(false);
  }
});
it('a file in a parcel can only be named inside of its folder', () => {
  const file = { path: 'a1'.repeat(8), filename: '../../plan.pdf', size: 3, sha256: 'a'.repeat(64) };
  expect(parcelFileSchema.safeParse(file).success).toBe(true);
  for (const path of ['../' + 'a'.repeat(16), 'a/'.repeat(8), 'c:' + 'a'.repeat(16), 'a'.repeat(16) + '.exe', '', 'con', 'A'.repeat(16)]) expect(parcelFileSchema.safeParse({ ...file, path }).success).toBe(false);
});
it('a record has its cells and what the other program showed', () => {
  expect(parcelRecordSchema.parse({ id: id('rec', 'One'), createdAt: at, cells: { [id('fld', 'Title')]: 'Poster' }, shown: { x: '3' } })).toMatchObject({ createdBy: null });
});
