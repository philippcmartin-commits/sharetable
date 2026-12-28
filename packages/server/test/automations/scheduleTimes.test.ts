import { scheduleSchema } from '@sharetable/shared';
import type { Schedule } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { lastTime, nextTime, nextTimes } from '../../src/automation/schedule/times.ts';

const ms = (text: string) => Date.parse(text);
const at = (...texts: string[]) => texts.map((text) => { const [hour = 0, minute = 0] = text.split(':').map(Number); return { hour, minute }; });
/** The next times as the clocks in the zone show them, with the difference to UTC. */
const shown = (schedule: Schedule, after: string, count: number, timeZone = 'timeZone' in schedule ? schedule.timeZone : 'UTC') => nextTimes(scheduleSchema.parse(schedule), ms(after), count)
  .map((time) => Temporal.Instant.fromEpochMilliseconds(time).toZonedDateTimeISO(timeZone).toString({ timeZoneName: 'never', smallestUnit: 'minute' }));
const daily = (timeZone: string, start: string, ...times: string[]): Schedule => ({ every: 'days', step: 1, start, times: at(...times), timeZone });

describe('the next time of a schedule', () => {
  it('counts minutes and hours from the start, in real time', () => {
    const quarter: Schedule = { every: 'minutes', step: 15, start: '2026-12-25T10:07:30.000Z' };
    expect(nextTimes(quarter, ms('2026-12-25T10:22:30Z'), 2)).toEqual([ms('2026-12-25T10:37:30Z'), ms('2026-12-25T10:52:30Z')]);
    expect(nextTime(quarter, ms('2026-12-25T10:22:29.999Z'))).toBe(ms('2026-12-25T10:22:30Z'));
    // Over the change of the clocks in New York the hours stay 6 hours long.
    expect(shown({ every: 'hours', step: 6, start: '2026-03-07T17:00:00Z' }, '2026-03-07T17:00:00Z', 4, 'America/New_York'))
      .toEqual(['2026-03-07T18:00-05:00', '2026-03-08T00:00-05:00', '2026-03-08T07:00-04:00', '2026-03-08T13:00-04:00']);
  });
  it('never comes before the start, and may be the start itself', () => {
    expect(nextTime({ every: 'hours', step: 1, start: '2027-01-01T00:00:00Z' }, 0)).toBe(ms('2027-01-01T00:00:00Z'));
    expect(shown(daily('Europe/Berlin', '2026-12-25T08:00:00Z', '08:00', '09:00', '17:30'), '2020-01-01T00:00:00Z', 3)).toEqual(['2026-12-25T09:00+01:00', '2026-12-25T17:30+01:00', '2026-12-26T08:00+01:00']);
  });
  it('comes once, and then never again', () => {
    const once: Schedule = { every: 'once', at: '2026-12-31T23:00:00.000Z' };
    expect(nextTimes(once, ms('2026-12-31T22:59:59Z'), 5)).toEqual([ms(once.at)]);
    expect(nextTime(once, ms(once.at))).toBeNull();
  });
  it('takes the first day from the zone, not from UTC', () => {
    // In Auckland it is the 26th already.
    expect(shown({ ...daily('Pacific/Auckland', '2026-12-25T12:00:00Z', '06:00'), step: 3 } as Schedule, '2026-12-25T12:00:00Z', 3)).toEqual(['2026-12-26T06:00+13:00', '2026-12-29T06:00+13:00', '2027-01-01T06:00+13:00']);
  });
  it('runs from Monday to Friday, whatever the order of the settings', () => {
    const work: Schedule = { every: 'weeks', step: 1, start: '2026-12-23T00:00:00Z', times: at('18:00', '06:00'), timeZone: 'Europe/Berlin', weekdays: [5, 1, 4, 2, 3] };
    expect(shown(work, '2026-12-24T17:00:00Z', 4)).toEqual(['2026-12-25T06:00+01:00', '2026-12-25T18:00+01:00', '2026-12-28T06:00+01:00', '2026-12-28T18:00+01:00']);
  });
  it('keeps every second week over the end of the year, with weeks from Monday to Sunday', () => {
    // The start is a Wednesday. The Sunday belongs to its week, the Monday before is over.
    const second: Schedule = { every: 'weeks', step: 2, start: '2026-12-16T00:00:00Z', times: at('09:00'), timeZone: 'Europe/Berlin', weekdays: [0, 1] };
    expect(shown(second, '2026-12-01T00:00:00Z', 5)).toEqual(['2026-12-20T09:00+01:00', '2026-12-28T09:00+01:00', '2027-01-03T09:00+01:00', '2027-01-11T09:00+01:00', '2027-01-17T09:00+01:00']);
  });
  it('finds the last day of each month and leaves out the 31st where there is none', () => {
    const monthly = (...days: number[]): Schedule => ({ every: 'months', step: 1, start: '2027-01-01T00:00:00Z', times: at('12:00'), timeZone: 'UTC', days });
    const days = (schedule: Schedule, count: number) => shown(schedule, '2027-01-01T00:00:00Z', count).map((text) => text.slice(5, 10));
    expect(days(monthly(-1), 4)).toEqual(['01-31', '02-28', '03-31', '04-30']);
    expect(days(monthly(31), 4)).toEqual(['01-31', '03-31', '05-31', '07-31']);
    // The last day and the 31st are the same day in January. The 30th from the end doesn't exist in February.
    expect(days(monthly(31, -1, -30), 6)).toEqual(['01-02', '01-31', '02-28', '03-02', '03-31', '04-01']);
  });
  it('waits years for 29 February and gives up on 31 February', () => {
    const february = (day: number): Schedule => ({ every: 'months', step: 12, start: '2096-02-01T00:00:00Z', times: at('12:00'), timeZone: 'UTC', days: [day] });
    // 2100 is no leap year.
    expect(shown(february(29), '2096-02-01T00:00:00Z', 3)).toEqual(['2096-02-29T12:00+00:00', '2104-02-29T12:00+00:00', '2108-02-29T12:00+00:00']);
    expect(nextTime(february(31), ms('2096-02-01T00:00:00Z'))).toBeNull();
  });
});

describe('a change of the clocks', () => {
  it('in spring: the next minute that exists, and only one run when two times meet there', () => {
    expect(shown(daily('America/New_York', '2026-01-01T00:00:00Z', '02:00', '02:30', '03:00'), '2026-03-07T20:00:00Z', 2)).toEqual(['2026-03-08T03:00-04:00', '2026-03-09T02:00-04:00']);
    expect(shown(daily('Europe/Berlin', '2026-01-01T00:00:00Z', '02:30'), '2026-03-28T02:00:00Z', 2)).toEqual(['2026-03-29T03:00+02:00', '2026-03-30T02:30+02:00']);
    expect(shown(daily('Australia/Lord_Howe', '2026-01-01T00:00:00Z', '02:15'), '2026-10-03T00:00:00Z', 2)).toEqual(['2026-10-04T02:30+11:00', '2026-10-05T02:15+11:00']);
  });
  it('in autumn: once, the first time', () => {
    expect(shown(daily('America/New_York', '2026-01-01T00:00:00Z', '01:30'), '2026-10-31T12:00:00Z', 2)).toEqual(['2026-11-01T01:30-04:00', '2026-11-02T01:30-05:00']);
    expect(shown(daily('Europe/Berlin', '2026-01-01T00:00:00Z', '02:30', '03:00'), '2026-10-24T12:00:00Z', 3)).toEqual(['2026-10-25T02:30+02:00', '2026-10-25T03:00+01:00', '2026-10-26T02:30+01:00']);
    expect(shown(daily('Australia/Lord_Howe', '2026-01-01T00:00:00Z', '01:45'), '2026-04-04T00:00:00Z', 2)).toEqual(['2026-04-05T01:45+11:00', '2026-04-06T01:45+10:30']);
    // Between the two: nothing until the next day.
    expect(shown(daily('America/New_York', '2026-01-01T00:00:00Z', '01:30'), '2026-11-01T06:10:00Z', 1)).toEqual(['2026-11-02T01:30-05:00']);
  });

  /** Walks through real time minute by minute and watches the clock on the wall, without any of the calculation above. */
  function watched(schedule: Extract<Schedule, { timeZone: string }>, from: number, to: number, wall: number[]): number[] {
    const DAY = 86_400_000;
    const start = ms(schedule.start);
    const local = (time: number) => wall[(time - from) / 60_000]!;
    const firstDay = Math.floor(local(start) / DAY);
    const known = new Map<number, boolean>();
    const fits = (day: number): boolean => {
      const planned = known.get(day) ?? isPlanned(day);
      known.set(day, planned);
      return planned;
    };
    const isPlanned = (day: number): boolean => {
      const [date, first] = [new Date(day * DAY), new Date(firstDay * DAY)];
      if (schedule.every === 'days') return (day - firstDay) % schedule.step === 0;
      // Day 4 of 1970 was a Monday, counted from 0.
      if (schedule.every === 'weeks') return schedule.weekdays.includes(date.getUTCDay()) && (Math.floor((day - 4) / 7) - Math.floor((firstDay - 4) / 7)) % schedule.step === 0;
      const length = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
      const months = (date.getUTCFullYear() - first.getUTCFullYear()) * 12 + date.getUTCMonth() - first.getUTCMonth();
      return months % schedule.step === 0 && (schedule.days.includes(date.getUTCDate()) || schedule.days.includes(date.getUTCDate() - length - 1));
    };
    const minutes = new Set(schedule.times.map(({ hour, minute }) => hour * 60 + minute));
    const found: number[] = [];
    let latest = local(from);
    for (let time = from + 60_000; time <= to; time += 60_000) {
      let isDue = false;
      // Everything the wall clock shows for the first time now, also what it jumped over.
      for (let show = latest + 60_000; show <= local(time); show += 60_000) isDue ||= minutes.has((show % DAY) / 60_000) && fits(Math.floor(show / DAY));
      latest = Math.max(latest, local(time));
      if (isDue && time >= start) found.push(time);
    }
    return found;
  }
  // Beirut jumps over midnight, St. John's went back from 00:01 to 23:01 the day before, Apia left out a whole day.
  it.each([
    ['America/New_York', '2026-03-01'], ['America/New_York', '2026-10-25'], ['Europe/Berlin', '2026-03-22'], ['Europe/Berlin', '2026-10-18'], ['Australia/Lord_Howe', '2026-03-29'], ['Australia/Lord_Howe', '2026-09-27'],
    ['Asia/Beirut', '2025-03-23'], ['Asia/Beirut', '2025-10-19'], ['America/St_Johns', '2010-10-31'], ['America/St_Johns', '2010-03-07'], ['Pacific/Apia', '2011-12-23'],
  ])('fits a clock on the wall in %s from %s', (timeZone, day) => {
    const from = ms(`${day}T00:00:00Z`);
    const minutes = 16 * 1440;
    const to = from + minutes * 60_000;
    const wall = Array.from({ length: minutes + 1 }, (_, minute) => from + minute * 60_000)
      .map((time) => time + Temporal.Instant.fromEpochMilliseconds(time).toZonedDateTimeISO(timeZone).offsetNanoseconds / 1_000_000);
    // The clocks do change in these days.
    expect(new Set(wall.map((time, minute) => time - minute * 60_000)).size).toBe(2);
    let seed = from / 86_400_000;
    const random = (below: number) => { seed = (seed * 48_271) % 2_147_483_647; return seed % below; };
    const some = <T>(count: number, make: () => T): T[] => Array.from({ length: 1 + random(count) }, make);
    for (let round = 0; round < 15; round += 1) {
      const base = { step: 1 + random(3), start: new Date(from + random(5000) * 60_000).toISOString(), timeZone, times: some(8, () => ({ hour: random(3) === 0 ? 23 : random(4), minute: random(12) * 5 })) };
      const schedule: Extract<Schedule, { timeZone: string }> = round % 3 === 0 ? { ...base, every: 'days' } : round % 3 === 1 ? { ...base, every: 'weeks', weekdays: some(6, () => random(7)) }
        : { ...base, every: 'months', days: some(20, () => (random(2) === 0 ? 1 : -1) * (1 + random(31))) };
      const expected = watched(schedule, from, to, wall);
      const label = JSON.stringify(schedule);
      expect(nextTimes(schedule, from, expected.length + 1).filter((time) => time <= to), label).toEqual(expected);
      for (let probe = 0; probe < 5; probe += 1) {
        const until = from + random(minutes) * 60_000 + random(3) - 1;
        expect(nextTime(schedule, until) ?? 0, label).toSatisfy((next: number) => (expected.find((time) => time > until) ?? next) === next);
        expect(lastTime(schedule, from, until), label).toBe(expected.findLast((time) => time <= until) ?? from);
      }
    }
  });
  it('finds the last of half a million times at once', () => {
    const started = performance.now();
    expect(lastTime({ every: 'minutes', step: 1, start: '2025-01-01T00:00:00Z' }, ms('2025-01-01T00:00:00Z'), ms('2026-01-01T00:00:30Z'))).toBe(ms('2026-01-01T00:00:00Z'));
    expect(performance.now() - started).toBeLessThan(500);
  });
});
