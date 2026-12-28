import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { OverviewActivity, OverviewBase } from '@sharetable/shared';
import { busiest, daysText, daysUntil, largestFirst, sorted, sortedBy, spanText, sumOf, trashText } from '../../src/overview/figures.ts';
import type { SortKey } from '../../src/overview/figures.ts';

const content = (records: number, dataBytes = 0, fileBytes = 0) => ({ records, trashed: 0, dataBytes, files: 0, fileBytes });
const activity = (more: Partial<OverviewActivity> = {}): OverviewActivity => ({ today: '2026-12-02', changesPerDay: [0, 4, 0, 1], comments: 0, people: [], runs: 0, failedRuns: 0, ...more });
const base = (name: string, more: Partial<OverviewBase> = {}): OverviewBase =>
  ({ id: newId('base'), name, tables: [], trashedTables: null, content: content(0), interfaces: 0, automations: 0, people: 1, activity: null, lastChange: null, ...more });
const inside = (one: OverviewBase) => ({ base: one, workspace: { id: newId('workspace'), name: 'Studio' } });

it('sorts by every column in both directions, with what is unknown at the end', () => {
  const change = (at: string): OverviewBase['lastChange'] => ({ at, user: null, via: 'app' });
  const bases = [
    base('Plan 10', { content: content(5, 10, 300), lastChange: change('2026-12-01T00:00:00.000Z') }), base('Älter', { content: null }),
    base('Plan 2', { content: content(50, 30, 100), lastChange: change('2026-12-03T00:00:00.000Z') }), base('brief', { content: content(5, 20, 200), lastChange: change('2026-12-02T00:00:00.000Z') }),
  ].map(inside);
  const names = (by: SortKey, isDown: boolean) => sorted(bases, { by, isDown }).map((one) => one.base.name);
  expect(names('name', false)).toEqual(['Älter', 'brief', 'Plan 2', 'Plan 10']);
  expect(names('name', true)).toEqual(['Plan 10', 'Plan 2', 'brief', 'Älter']);
  expect(names('records', true)).toEqual(['Plan 2', 'brief', 'Plan 10', 'Älter']);
  expect(names('records', false)).toEqual(['brief', 'Plan 10', 'Plan 2', 'Älter']);
  expect(names('data', true)).toEqual(['Plan 2', 'brief', 'Plan 10', 'Älter']);
  expect(names('files', true)).toEqual(['Plan 10', 'brief', 'Plan 2', 'Älter']);
  expect(names('change', true)).toEqual(['Plan 2', 'brief', 'Plan 10', 'Älter']);
});
it('begins with the largest, and turns round at the second click', () => {
  const first = sortedBy({ by: 'name', isDown: false }, 'data');
  expect([first, sortedBy(first, 'data'), sortedBy(first, 'name')]).toEqual([{ by: 'data', isDown: true }, { by: 'data', isDown: false }, { by: 'name', isDown: false }]);
});
it('shows no sum before all of its parts are known', () => {
  const [known, counting] = [base('A', { content: content(2) }), base('B', { content: null })];
  const records = (bases: OverviewBase[]) => sumOf(bases, (one) => one.content?.records);
  expect([records([known, known]), records([known, counting]), records([])]).toEqual([4, null, 0]);
});
it('puts tables with much data or large files first', () => {
  const table = (name: string, data: number, files: number) => ({ id: newId('table'), name, content: content(1, data, files) });
  expect(largestFirst([table('small', 10, 0), table('files', 1, 500), table('data', 90, 0)]).map(({ name }) => name)).toEqual(['files', 'data', 'small']);
});
it('adds up what a person did in several bases, and keeps automations apart', () => {
  const [ada, ben] = [{ id: newId('user'), name: 'Ada' }, { id: newId('user'), name: 'Ben' }];
  const bases = [
    base('A', { activity: activity({ people: [{ user: ben, via: 'app', changes: 6 }, { user: ada, via: 'app', changes: 2 }] }) }),
    base('B', { activity: activity({ people: [{ user: ada, via: 'app', changes: 5 }, { user: null, via: 'automation', changes: 1 }] }) }), base('C'),
  ];
  expect(busiest(bases).map(({ name, changes, bases: places }) => [name, changes, places])).toEqual([['Ada', 7, ['B', 'A']], ['Ben', 6, ['A']], ['Automations', 1, ['B']]]);
});
it('says what the bars show', () => {
  expect(daysUntil('2026-03-01', 3)).toEqual(['2026-02-27', '2026-02-28', '2026-03-01']);
  expect(daysText(activity())).toMatch(/^5 changes in the last 4 days, most on .*30.* with 4$/);
  expect(daysText(activity({ changesPerDay: [0, 1] }))).toMatch(/^1 change in the last 2 days/);
  expect(daysText(activity({ changesPerDay: [0, 0] }))).toBe('No changes in the last 2 days');
});
it('says from which time the numbers are, and why it is short', () => {
  expect(spanText({ changes: 30, runs: 30 })).toBe('Changes, comments and runs: the last 30 days.');
  expect(spanText({ changes: 30, runs: 1 })).toContain('the last 1 day. The server keeps them no longer.');
});
it('says what is in the trash', () => {
  expect(trashText(base('A', { content: { ...content(1), trashed: 1 }, trashedTables: { tables: 2, content: null } }))).toBe('1 record and 2 tables');
  expect(trashText(base('A', { content: null }))).toBe('…');
});
