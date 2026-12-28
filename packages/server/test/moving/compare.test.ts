import { newId } from '@sharetable/shared';
import type { ComparedField, Id } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { likenessOf } from '../../src/data/moving/unpack/compare.ts';
import { office } from '../automationApi/office.ts';
import { written } from './parcels.ts';

it.each([
  ['same', 'a', 'a'], ['same', null, null], ['same', '', null], ['same', ['a', 'b'], 'a, b'], ['same', 0.1 + 0.2, '0.3'], ['same', 5, '5'], ['same', { b: 1 }, '{"b":1}'],
  ['rounded', 3.33, '3.3333333333'], ['rounded', '2.35', '2.345'], ['rounded', '2.34', '2.345'], ['rounded', ['1.5', '2'], ['1.52', '2']],
  ['same', '5.00', '5'], ['same', '12345678901234567890', '12345678901234567890'], ['same', '1000000000000000000000', '1e+21'], ['same', '3.33333333333333333333', '3.3333333333333335'],
  ['otherForm', '2026-12-01T00:00:00.000Z', '2026-12-01'], ['otherForm', 'checked', 'true'], ['otherForm', false, null], ['otherForm', null, 'false'], ['otherForm', '0', 'false'],
  ['different', 'a', 'b'], ['different', 'a', null], ['different', 7, '8'], ['different', '2.35', '2.36'], ['different', '3.33', '3.34'], ['different', 1e21, '1'], ['different', ['a', 'b'], ['b', 'a']], ['different', ['a'], ['a', 'a']],
  ['different', null, '0'], ['different', '0', null], ['different', '0.00', null], ['different', 'No', null],
  ['different', 3, '3.4'], ['different', 10, '10.5'], ['different', 0, '0.5'], ['different', '0.5', '0'], ['different', 1_000_000, '1000000.4'], ['different', 1e12, '1000000000000.4'],
  ['different', 1e12, '1000000000001'], ['different', '12345678901234567895', '12345678901234567000'], ['different', '1234567890123456789012', '1.234567890123457e+21'],
  ['different', '2026-12-01', '2026-12-02'], ['different', 'true', null], ['different', ['1.52', 'x'], ['1.5', 'y']],
] as const)('%s: %j there and %j here', (likeness, there, here) => { expect(likenessOf(there, here as string | string[] | null)).toBe(likeness); });

/** What a field shows tells whether a whole number can be one that was rounded. */
it.each([
  ['rounded', 3, '3.4', 0], ['rounded', '0', '0.49', 0], ['different', 3, '3.6', 0], ['different', 3, '3.4', 2], ['rounded', 3, '3.004', 2], ['different', '1.5', '1.52', 2], ['rounded', '0.33', '0.3333', 2], ['different', 3, '4', 0],
] as const)('%s: %j there and %j here, in a field with digits after the point', (likeness, there, here, digits) => { expect(likenessOf(there, here, digits)).toBe(likeness); });

it('the report counts what differs and shows ten of them', async () => {
  const s = await office();
  const NOW = '2026-12-01T10:00:00.000Z';
  const [name, number, double, quiet] = [newId('field'), newId('field'), newId('field'), newId('field')];
  const field = (id: string, title: string, type: string, options: object, compare?: true) => ({ id, name: title, type, options, ...(compare ? { compare } : {}) });
  const table = newId('table');
  const folder = written({
    format: 'sharetable-parcel', version: 1, from: { program: 'By hand', id: null, readAt: NOW }, base: { name: 'Compared', timeZone: 'UTC' }, people: [], automations: [], interfaces: [], left: [],
    tables: [{ id: table, name: 'Things', primaryFieldId: name, views: [], records: 40, fields: [
      field(name, 'Name', 'text', {}), field(number, 'Number', 'number', { precision: 3, allowNegative: false }), field(double, 'Double', 'formula', { formula: `{${number}} * 2` }, true), field(quiet, 'Quiet', 'formula', { formula: '1' }),
    ] }],
  }, { [table]: Array.from({ length: 40 }, (_, index) => ({
    id: newId('record'), createdAt: NOW, cells: { [name]: `N ${index}`, [number]: index + 0.125 },
    // The first 20 as here, then 5 rounded, 14 with another result, and one of which nothing is known.
    ...(index === 39 ? {} : { shown: { [double]: index < 20 ? index * 2 + 0.25 : index < 25 ? index * 2 + 0.3 : -index, [quiet]: 7 } }),
  })) });
  const { moving } = s.running.parts;
  const userId = s.db.prepare("SELECT id FROM users WHERE name = 'Ada'").get()?.['id'] as Id<'user'>;
  const { id, done } = moving.unpack({ from: folder, workspaceId: s.workspaceId as Id<'workspace'>, userId, name: null, people: { match: 'names' }, need: () => undefined });
  expect(await done).toBeNull();
  const base = moving.read(userId, id).baseId!;
  const { compared } = await s.must('ada', 'GET', `/bases/${base}/arrival`) as { compared: ComparedField[] };
  expect(compared).toMatchObject([{ where: 'Things / Double', records: 39, rounded: 5, otherForm: 0, different: 14 }]);
  expect(compared[0]?.examples).toHaveLength(10);
  expect(compared[0]?.examples[0]).toMatchObject({ there: '-25', here: '50.25' });
  const { records } = await s.must('ada', 'POST', `/bases/${base}/tables/${compared[0]?.tableId}/records/query`, {});
  expect(records.map((record: { id: string }) => record.id)).toContain(compared[0]?.examples[0]?.recordId);
});

it('a result that is missing was empty there, and linked records are compared by their names', async () => {
  const s = await office();
  const NOW = '2026-12-01T10:00:00.000Z';
  const [name, link, target, of, fixed, tableId, viaId] = [newId('field'), newId('field'), newId('field'), newId('field'), newId('field'), newId('table'), newId('table')];
  const [a, b, one, two, three, lost] = [newId('record'), newId('record'), newId('record'), newId('record'), newId('record'), newId('record')];
  const field = (id: string, title: string, type: string, options: object, compare = false) => ({ id, name: title, type, options, compare });
  const toItself = { tableId, reverseFieldId: null, side: 'from' };
  const folder = written({
    format: 'sharetable-parcel', version: 1, from: { program: 'By hand', id: null, readAt: NOW }, base: { name: 'Lookups', timeZone: 'UTC' }, people: [], automations: [], interfaces: [], left: [],
    tables: [
      { id: tableId, name: 'Things', primaryFieldId: name, views: [], records: 2, fields: [field(name, 'Name', 'text', {}), field(target, 'Friends', 'link', toItself)] },
      { id: viaId, name: 'Via', primaryFieldId: fixed, views: [], records: 3, fields: [
        field(fixed, 'Fixed', 'formula', { formula: '"x"' }, true), field(link, 'Things', 'link', toItself), field(of, 'Friends of those', 'lookup', { linkFieldId: link, targetFieldId: target, filter: null }, true),
      ] },
    ],
  }, {
    [tableId]: [{ id: a, createdAt: NOW, cells: { [name]: 'A', [target]: [a, b] } }, { id: b, createdAt: NOW, cells: { [name]: 'B' } }],
    [viaId]: [
      { id: one, createdAt: NOW, cells: { [link]: [a] }, shown: { [fixed]: 'x', [of]: [a, b] } }, { id: two, createdAt: NOW, cells: { [link]: [a] }, shown: { [of]: [a, lost] } }, { id: three, createdAt: NOW, cells: {}, shown: {} },
    ],
  });
  const { moving } = s.running.parts;
  const userId = s.db.prepare("SELECT id FROM users WHERE name = 'Ada'").get()?.['id'] as Id<'user'>;
  const { id, done } = moving.unpack({ from: folder, workspaceId: s.workspaceId as Id<'workspace'>, userId, name: null, people: { match: 'names' }, need: () => undefined });
  expect(await done).toBeNull();
  const { compared } = moving.report(moving.read(userId, id).baseId!);
  expect(compared).toMatchObject([
    { where: 'Via / Fixed', records: 3, different: 2, examples: [{ there: '', here: 'x' }, { there: '', here: 'x' }] },
    { where: 'Via / Friends of those', records: 3, different: 1, examples: [{ there: 'A', here: 'A, B' }] },
  ]);
});
