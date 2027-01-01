import { expect, it, vi } from 'vitest';
import type { BaseDescription, FieldDescription, Id } from '@toastable/shared';
import { behindPage } from '../../src/api/door.ts';
import { buttonField } from '../../src/clicks/pageButtons.ts';
import { clicks, press } from '../../src/clicks/openClicks.ts';
import { linkTo, openingOf } from '../../src/clicks/opening.ts';
import { settle } from '../../src/state/homes.ts';
import { fieldsRead } from '../../src/interfaces/build/draft/addressFields.ts';
import { dependentsOf } from '../../src/structure/field/dependents.ts';

const button = (address?: object) => ({ id: 'fldGo', tableId: 'tblA', name: 'Go', description: '', type: 'button', options: { label: 'Go', color: 'blue', automationId: null, ...(address ? { address } : {}) } }) as unknown as FieldDescription;
const opens = button({ formula: '"https://example.com/" & {City name}', timeZone: 'UTC' });

const record = (value: unknown) => ({ id: 'recA', fields: { fldGo: value } });

it('a button that starts an automation opens nothing', () => { expect(openingOf(button(), record('https://example.com'))).toBeNull(); });
it('opens the address of the record in a tab that knows nothing of this one', () => {
  expect(openingOf(opens, record('https://example.com/Oslo'))).toEqual({ href: 'https://example.com/Oslo', place: null });
  expect(linkTo('https://example.com/Oslo')).toEqual({ href: 'https://example.com/Oslo', target: '_blank', rel: 'noopener noreferrer' });
  expect(linkTo('mailto:kim@example.com')).toMatchObject({ target: undefined, rel: 'noopener noreferrer' });
});
it('says why it opens nothing, and never opens what could run something', () => {
  expect(openingOf(opens, record(null))).toEqual({ why: 'There is nothing to open in this record.' });
  expect(openingOf(opens, record({ error: 'ERROR', message: 'This is no address' }))).toEqual({ why: 'This is no address' });
  for (const address of ['javascript:alert(1)', 'data:text/html,x', 'here']) expect(openingOf(opens, record(address)), address).toEqual({ why: 'This address can\'t be opened.' });
});
it('is among what stops working without a field that its formula reads', () => {
  const city = { id: 'fldCity', tableId: 'tblA', name: 'City Name', type: 'text', options: {} } as unknown as FieldDescription;
  const base = { tables: [{ id: 'tblA', name: 'Clients', fields: [city, opens], views: [] }] } as unknown as Parameters<typeof dependentsOf>[0];
  expect(dependentsOf(base, city).fields).toEqual([{ id: 'fldGo', name: 'Go', table: 'Clients' }]);
});
it('of a page takes the address that came with the record, leads to another page, and does neither in a draft', () => {
  const [baseId, interfaceId, pageId, other] = ['appA' as Id<'base'>, 'itfA' as Id<'interface'>, 'pagA' as Id<'page'>, 'pagB' as Id<'page'>];
  const on = (isDraft: boolean) => {
    const fields = [buttonField('tblA' as Id<'table'>, { id: 'look', label: 'Look', address: { formula: '', timeZone: 'UTC' } }), buttonField('tblA' as Id<'table'>, { id: 'go', label: 'Go', pageId: other })] as const;
    settle({ id: behindPage({ baseId, interfaceId, pageId, item: null, isDraft }), tables: [{ id: 'tblA', fields }] } as unknown as BaseDescription);
    return fields.map((field) => openingOf(field, { ...record('https://wrong.example'), buttons: { look: 'https://example.com/7' } }));
  };
  expect(on(false)).toMatchObject([{ href: 'https://example.com/7', place: null }, { place: { interfaceId, pageId: other, recordId: null } }]);
  expect(on(true)).toEqual(Array(2).fill({ why: 'Buttons work when the page is published.' }));
});
it('finds the fields that a formula reads, however they are written', () => {
  const fields = ['Name', 'City name', 'Code', 'IF', 'Braces }'].map((name, index) => ({ id: `fld${index}`, name })) as unknown as FieldDescription[];
  const read = (formula: string) => fieldsRead(formula, fields).map((id) => fields.find((field) => field.id === id)?.name);
  expect(read('IF({city name}, "x{Code}" & Name, \'{Code}\' & {Braces \\}})')).toEqual(['City name', 'Name', 'Braces }']);
  expect([read('"https://example.com/" & {fld2}'), read('{Nowhere} & {Na'), read('')]).toEqual([['Code'], [], []]);
});
it('does nothing in a cell where its condition hides it, also with the Enter key', () => {
  const opened = vi.fn();
  vi.stubGlobal('document', { createElement: () => ({ click: opened }) });
  const sent = vi.spyOn(clicks, 'click').mockResolvedValue();
  const [look, set] = [buttonField('tblB', { id: 'look', label: 'Look', address: { formula: '', timeZone: 'UTC' } }), buttonField('tblB', { id: 'set', label: 'Set', set: [] })];
  settle({ id: behindPage({ baseId: 'appA', interfaceId: 'itfA', pageId: 'pagB', item: null, isDraft: false }), tables: [{ id: 'tblB', fields: [look, set] }] } as unknown as BaseDescription);
  const one = { id: 'recA' as Id<'record'>, fields: {}, buttons: { look: 'https://example.com/7' } };
  for (const field of [look, set]) press(field, { ...one, hides: [look.id, set.id] });
  expect([opened.mock.calls.length, sent.mock.calls.length]).toEqual([0, 0]);
  for (const field of [look, set]) press(field, { ...one, hides: [] });
  expect([opened.mock.calls.length, sent.mock.calls.length]).toEqual([1, 1]);
  vi.unstubAllGlobals();
  sent.mockRestore();
});
