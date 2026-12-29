import { describe, expect, it } from 'vitest';
import { AppError } from '@toastable/shared';
import type { Field, Id } from '@toastable/shared';
import { office } from './office.ts';
import { input } from './workshop.ts';

const opening = (formula: string, more: object = {}) => input('Open', 'button', { label: 'Open', color: 'blue', automationId: null, address: { formula, ...more } });
const SEARCH = '"https://maps.example/?q=" & ENCODE_URL_COMPONENT({Name})';
function shop() {
  const o = office();
  const acme = o.add(o.clients, { [o.name]: 'Acme & Co', [o.rate]: 5 });
  const none = o.add(o.clients, {});
  const cells = (id: Id<'field'>) => [acme, none].map((record) => o.cell(o.clients, record, id));
  const refusal = (formula: string) => { try { o.field(o.clients, opening(formula)); return null; } catch (error) { return error instanceof AppError ? [error.path, error.message] : error; } };
  const optionsOf = (id: Id<'field'>) => o.schema().fields.get(id)?.options as Extract<Field, { type: 'button' }>['options'];
  return { ...o, acme, none, cells, refusal, optionsOf };
}

describe('a button that opens an address', () => {
  it('has one for each record, which follows the record', () => {
    const o = shop();
    const { id } = o.field(o.clients, opening(SEARCH));
    expect(o.optionsOf(id)).toEqual({ label: 'Open', color: 'blue', automationId: null, address: { formula: `"https://maps.example/?q=" & ENCODE_URL_COMPONENT({${o.name}})`, timeZone: 'UTC' } });
    expect(o.cells(id)).toEqual(['https://maps.example/?q=Acme%20%26%20Co', 'https://maps.example/?q=']);
    o.set(o.clients, o.acme, { [o.name]: 'Bolt' });
    expect(o.cells(id)[0]).toBe('https://maps.example/?q=Bolt');
    expect(o.wrong()).toEqual([]);
  });
  it('stores nothing that is not safe to open', () => {
    const o = shop();
    const { id } = o.field(o.clients, opening('{Status}'));
    const kept = (status: string | null) => { o.set(o.clients, o.acme, { [o.status]: status }); return o.cells(id)[0]; };
    const bad = { error: 'ERROR', message: expect.stringContaining('no address that a button can open') };
    expect(['https://example.com/a', ' mailto:kim@example.com ', '   ', null].map(kept)).toEqual(['https://example.com/a', 'mailto:kim@example.com', null, null]);
    expect(['javascript:alert(1)', 'data:text/html,<script>1</script>', 'example.com'].map(kept)).toEqual([bad, bad, bad]);
    expect(kept('tel:+4930')).toBe('tel:+4930');
  });
  it('says where a formula is wrong, and that it has to give a text', () => {
    const o = shop();
    expect(o.refusal('"https://" & {Nothing}')).toEqual([['options', 'address', 'formula', 13], 'There is no field with this name']);
    expect(o.refusal('{Rate} * 2')).toEqual([['options', 'address', 'formula'], 'The formula of a button has to give a text with an address']);
    expect(o.refusal('{Projects} & (')).toEqual([['options', 'address', 'formula', 14], expect.any(String)]);
  });
  it('knows its fields by their ID: a new name changes nothing, and one that is gone is an error until it is back', () => {
    const o = shop();
    const { id } = o.field(o.clients, opening('"https://example.com/" & {Status}'));
    const told = () => (o.fieldFor(o.owner, o.clients, id)?.options as { address: { formula: string } }).address.formula;
    o.update(o.clients, o.status, { field: { name: 'State' } });
    expect(told()).toBe('"https://example.com/" & {State}');
    o.removeField(o.clients, o.status);
    expect(o.cells(id)[0]).toMatchObject({ error: 'ERROR' });
    expect(o.wrong()).toEqual([]);
  });
  it('is made and changed only by who can read what the formula reads', () => {
    const o = shop();
    const { id } = o.field(o.clients, opening('"https://example.com/" & {Rate}'));
    o.fieldRule(o.creator, o.rate, 'hidden');
    const as = o.as(o.creator);
    expect(o.fieldFor(o.creator, o.clients, id)).toMatchObject({ incomplete: true, options: { address: { formula: `"https://example.com/" & {${o.rate}}` } } });
    expect(() => o.change(o.clients, id, opening('"https://example.com"'), false, as)).toThrow('uses a field you cannot see');
    expect(() => o.field(o.clients, input('Second', 'button', { label: 'Go', color: 'blue', automationId: null, address: { formula: `"https://example.com/" & {${o.rate}}` } }), as)).toThrow('no field with this name');
  });
  it('leaves nothing behind when it opens nothing any more, and its addresses when it becomes a text', () => {
    const o = shop();
    const { id } = o.field(o.clients, opening(SEARCH));
    o.change(o.clients, id, input('Open', 'button', { label: 'Open', color: 'blue', automationId: null }));
    expect([o.cells(id), o.optionsOf(id).address]).toEqual([[null, null], undefined]);
    expect(o.count(`SELECT count(*) AS n FROM records WHERE computed LIKE '%maps.example%'`)).toBe(0);
    o.change(o.clients, id, opening(SEARCH));
    o.change(o.clients, id, input('Open', 'url'));
    expect(o.cells(id)[0]).toBe('https://maps.example/?q=Acme%20%26%20Co');
    expect(o.wrong()).toEqual([]);
  });
  it('is worked out again when only its label changed: not at all', () => {
    const o = shop();
    const { id } = o.field(o.clients, opening('"https://example.com/" & NOW()'));
    const before = o.cells(id);
    o.clock.ms += 60_000;
    o.change(o.clients, id, input('Open', 'button', { label: 'Show', color: 'red', automationId: null, address: { formula: '"https://example.com/" & NOW()' } }));
    expect(o.cells(id)).toEqual(before);
  });
  it('cannot need itself', () => {
    const o = shop();
    const { id } = o.field(o.clients, opening(SEARCH));
    expect(() => o.change(o.clients, id, opening('"https://example.com/" & {Open}'))).toThrow('would need its own result');
  });
});
