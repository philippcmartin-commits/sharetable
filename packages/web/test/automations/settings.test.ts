import { describe, expect, it } from 'vitest';
import type { Expression, Schedule } from '@sharetable/shared';
import { standInFor } from '../../src/automations/conditions/standIn.ts';
import { clockFrom, dayText, newSchedule, scheduleText, sortedClocks } from '../../src/automations/settings/schedule/scheduleDraft.ts';
import { isCleared, withAdding, withValue, withoutField } from '../../src/automations/settings/writes.ts';
import { carriedPieces } from '../../src/automations/values/carried.ts';
import { scopeOf } from '../../src/automations/values/scope.ts';
import { base, draft, find, repeat, step, update } from './invented.ts';

const NOW = Date.parse('2026-05-04T12:20:00Z');
const BERLIN = 'Europe/Berlin';
const weekly: Schedule = { every: 'weeks', step: 2, start: '2026-01-01T00:00:00.000Z', times: [{ hour: 8, minute: 30 }], timeZone: 'Asia/Tokyo', weekdays: [1, 5] };

describe('schedules', () => {
  it('keeps times, zone and start when the kind changes', () => {
    expect(newSchedule('months', weekly, NOW, BERLIN)).toEqual({ every: 'months', step: 1, start: weekly.start, times: weekly.times, timeZone: 'Asia/Tokyo', days: [1] });
    expect(newSchedule('weeks', weekly, NOW, BERLIN)).toBe(weekly);
  });
  it('begins days at midnight of the zone, and "once" in the future', () => {
    // 14:20 in Berlin, so the day there began at 22:00 UTC of the day before.
    expect(newSchedule('days', null, NOW, BERLIN)).toEqual({ every: 'days', step: 1, start: '2026-05-03T22:00:00.000Z', times: [{ hour: 9, minute: 0 }], timeZone: BERLIN });
    expect(newSchedule('once', weekly, NOW, BERLIN)).toEqual({ every: 'once', at: '2026-05-04T13:00:00.000Z' });
  });
  it('says it as a sentence', () => {
    expect(scheduleText(weekly, BERLIN)).toBe('Every 2 weeks on Monday and Friday at 08:30');
    expect(scheduleText({ ...weekly, step: 1, weekdays: [5, 4, 3, 2, 1], times: [{ hour: 9, minute: 0 }, { hour: 17, minute: 5 }] }, BERLIN)).toBe('Every week on weekdays at 09:00 and 17:05');
    expect(scheduleText({ every: 'months', step: 1, start: weekly.start, times: [{ hour: 9, minute: 0 }], timeZone: BERLIN, days: [-1, 2] }, BERLIN)).toBe('Every month on the 2nd and last day at 09:00');
    expect(scheduleText({ every: 'once', at: '2026-05-04T13:00:00.000Z' }, BERLIN)).toBe('Once on 2026-05-04 at 15:00');
    expect([dayText(1), dayText(3), dayText(11), dayText(22)]).toEqual(['1st', '3rd', '11th', '22nd']);
  });
  it('reads times and keeps each only once, in order', () => {
    expect([clockFrom('7:05'), clockFrom('24:00'), clockFrom('09:60'), clockFrom('')]).toEqual([{ hour: 7, minute: 5 }, null, null, null]);
    expect(sortedClocks([{ hour: 9, minute: 30 }, { hour: 9, minute: 0 }, { hour: 9, minute: 30 }])).toEqual([{ hour: 9, minute: 0 }, { hour: 9, minute: 30 }]);
  });
});
describe('fields that a step fills in', () => {
  const text: Expression = { k: 'value', value: 'a' };
  it('leaves every other field alone and tells "clear it" from "leave it"', () => {
    const writes = withValue({ fldTitle: text }, 'fldDue', null);
    expect(writes).toEqual({ fldTitle: text, fldDue: { k: 'value', value: null } });
    expect([isCleared(writes['fldDue'] as Expression), isCleared(text)]).toEqual([true, false]);
    expect(withoutField(writes, 'fldDue')).toEqual({ fldTitle: text });
  });
  it('keeps "add to what is there" while the value changes', () => {
    const adding = withAdding({ fldClient: text }, 'fldClient', true);
    expect(adding).toEqual({ fldClient: { add: text } });
    expect(withValue(adding, 'fldClient', { k: 'value', value: 'b' })).toEqual({ fldClient: { add: { k: 'value', value: 'b' } } });
    expect(withAdding(adding, 'fldClient', false)).toEqual({ fldClient: text });
  });
});
describe('conditions on any value', () => {
  const content = draft(find('stpA'), repeat('stpR', [update('stpU')], { k: 'ref', from: 'stpA', path: ['records'] }));
  const scope = scopeOf(content, step('stpU'), base);
  const kind = (left: Expression | null): string => standInFor(left, scope).type;
  it('offers the questions of the field that the value comes from', () => {
    expect(kind({ k: 'item', loop: step('stpR'), path: ['cells', 'fldBudget'] })).toBe('number');
    expect(kind({ k: 'item', loop: step('stpR'), path: ['cells', 'fldPaid'] })).toBe('checkbox');
    const status = standInFor({ k: 'item', loop: step('stpR'), path: ['cells', 'fldStatus'] }, scope);
    expect(status.type === 'singleSelect' && status.options.options.map(({ name }) => name)).toEqual(['Open', 'Done']);
    expect(kind(null)).toBe('text');
  });
});
describe('values from the clipboard', () => {
  it('takes only what has the form of a value', () => {
    const pill = { k: 'ref', from: 'trigger', path: ['name'] };
    expect(carriedPieces(JSON.stringify(['a ', pill]))).toEqual(['a ', pill]);
    for (const bad of ['', 'no', '{}', '[{"k":"ref","from":1,"path":[]}]', '[{"k":"other"}]', '[{"k":"text","parts":[{"k":"item"}]}]', '[3]']) expect(carriedPieces(bad)).toBeNull();
  });
});
