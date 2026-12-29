import type { BaseDescription, FieldDescription } from '@toastable/shared';
import { describe, expect, it } from 'vitest';
import { readDate } from '../../src/fields/readDate.ts';
import { dayZoneOf } from '../../src/fields/zones.ts';
import { clockOf, momentOf } from '../../src/fields/moments.ts';
import { exampleText, nowText, otherZoneOf, zoneSign } from '../../src/fields/zones.ts';

const base = { timeZone: 'Europe/Berlin', tables: [] } as unknown as BaseDescription;
const field = (type: string, options: object) => ({ id: 'fldA', name: 'When', type, options, shows: null }) as unknown as FieldDescription;
const time = (timeZone: string | null) => field('dateTime', { format: 'iso', hour12: false, timeZone });

describe('the zone of a field', () => {
  it('has a sign only if clocks there show something else than in the base', () => {
    expect([time(null), time('Europe/Paris'), time('America/New_York'), field('createdTime', { withTime: true, timeZone: 'Asia/Kolkata' }), field('createdTime', { withTime: true }), field('text', {})].map((one) => otherZoneOf(one, base)))
      .toEqual([null, null, 'America/New_York', 'Asia/Kolkata', null, null]);
    expect(zoneSign(time('America/New_York'), base)).toEqual({ icon: 'clock', words: 'Shows times in New York, not in Berlin as the base' });
  });
  it('decides when its days begin in a filter', () => {
    expect([time('America/New_York'), time(null), field('date', { format: 'iso' }), field('modifiedTime', { withTime: false, watchedFieldIds: null, timeZone: 'UTC' })].map((one) => dayZoneOf(one, base))).toEqual(['America/New_York', 'Europe/Berlin', 'Europe/Berlin', 'UTC']);
  });
  it('is explained with a time as an example', () => {
    const winter = Date.parse('2026-12-14T10:00:00.000Z');
    expect(exampleText('Europe/Berlin', 'America/New_York', winter)).toBe('14:00 in Berlin is 08:00 in New York.');
    expect(exampleText('America/New_York', 'Asia/Kolkata', winter)).toBe('14:00 in New York is 00:30 on the next day in Kolkata.');
    expect(exampleText('Asia/Tokyo', 'Pacific/Honolulu', winter)).toBe('14:00 in Tokyo is 19:00 on the day before in Honolulu.');
    expect(exampleText('UTC', 'Europe/London', winter)).toMatch(/^Not today, but for example on .*: 14:00 in UTC is 15:00 in London\.$/);
    expect(exampleText('Europe/Berlin', 'Europe/Paris', winter)).toBe('');
    expect(nowText('Asia/Kolkata', winter)).toContain('15:30');
  });
});

describe('an hour that comes twice', () => {
  const [first, second] = ['2026-10-25T00:30:00.000Z', '2026-10-25T01:30:00.000Z'];
  it('stays the one it was when its minutes change', () => {
    expect([first, second].map((old) => clockOf(old, 'Europe/Berlin')?.time)).toEqual(['02:30', '02:30']);
    expect([first, second, null].map((old) => momentOf('2026-10-25', '02:45', 'Europe/Berlin', old))).toEqual(['2026-10-25T00:45:00.000Z', '2026-10-25T01:45:00.000Z', '2026-10-25T00:45:00.000Z']);
    expect(readDate('2026-10-25 02:45', { as: 'dateTime', format: 'iso', hour12: false, timeZone: 'Europe/Berlin' }, '2026-10-25', second)).toEqual({ value: '2026-10-25T01:45:00.000Z' });
  });
  it('makes no difference on other days, nor for an hour that is skipped', () => {
    expect(momentOf('2026-12-14', '14:00', 'Europe/Berlin', second)).toBe('2026-12-14T13:00:00.000Z');
    expect(momentOf('2026-07-14', '14:00', 'Europe/Berlin', second)).toBe('2026-07-14T12:00:00.000Z');
    expect([first, second].map((old) => momentOf('2026-03-29', '02:30', 'Europe/Berlin', old))).toEqual(['2026-03-29T01:30:00.000Z', '2026-03-29T01:30:00.000Z']);
  });
});
