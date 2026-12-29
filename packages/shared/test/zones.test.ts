import { describe, expect, it } from 'vitest';
import type { Field } from '../src/index.ts';
import { asksForZone, followsBase, sameClocks, zoneExample, zoneOf } from '../src/index.ts';

const field = (type: string, options: object): Field => ({ id: 'fldA', tableId: 'tblA', name: 'When', description: '', type, options }) as unknown as Field;
const at = (day: string): number => Date.parse(`${day}T10:00:00.000Z`);

describe('zones', () => {
  it('are the same when their clocks are', () => {
    expect([sameClocks('Europe/Berlin', 'Europe/Paris'), sameClocks('UTC', 'Etc/UTC'), sameClocks('Europe/Berlin', 'Africa/Lagos'), sameClocks('UTC', 'Europe/London'), sameClocks('America/New_York', 'Asia/Kolkata')]).toEqual([true, true, false, false, false]);
  });
  it('are those of the field before those of the base', () => {
    const base = { timeZone: 'Europe/Berlin' };
    expect([field('dateTime', { timeZone: null }), field('dateTime', { timeZone: 'UTC' }), field('createdTime', { withTime: true }), field('modifiedTime', { withTime: true, timeZone: 'Asia/Kolkata' })].map((one) => zoneOf(one, base))).toEqual(['Europe/Berlin', 'UTC', 'Europe/Berlin', 'Asia/Kolkata']);
  });
  it('are asked about only for times that name none', () => {
    const asks = (type: string, options: object) => asksForZone(field(type, options), 'America/New_York', 'Europe/Berlin');
    expect([asks('dateTime', { timeZone: null }), asks('createdTime', { withTime: true }), asks('dateTime', { timeZone: 'UTC' }), asks('createdTime', { withTime: false }), asks('date', {}), asks('text', {})]).toEqual([true, true, false, false, false, false]);
    expect(asksForZone(field('dateTime', { timeZone: null }), 'Europe/Paris', 'Europe/Berlin')).toBe(false);
    expect(followsBase(field('createdTime', { withTime: false }))).toBe(true);
  });
  it('have an example, also on the day before or after', () => {
    expect(zoneExample('Europe/Berlin', 'America/New_York', at('2026-12-14'))).toEqual({ day: '2026-12-14', isToday: true, from: '14:00', to: '08:00', shift: 0 });
    expect(zoneExample('America/New_York', 'Asia/Kolkata', at('2026-12-14'))).toMatchObject({ to: '00:30', shift: 1 });
    expect(zoneExample('Asia/Tokyo', 'Pacific/Honolulu', at('2026-12-14'))).toMatchObject({ to: '19:00', shift: -1 });
  });
  it('take the example from a day on which clocks differ', () => {
    // In winter clocks in London show the same as UTC.
    expect(zoneExample('UTC', 'Europe/London', at('2026-12-14'))).toEqual({ day: '2027-04-14', isToday: false, from: '14:00', to: '15:00', shift: 0 });
    expect(zoneExample('Europe/Berlin', 'Europe/Paris', at('2026-12-14'))).toBeNull();
  });
});
