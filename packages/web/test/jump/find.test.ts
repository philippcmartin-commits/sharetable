import { expect, it } from 'vitest';
import { findGoals } from '../../src/jump/find.ts';
import type { Goal } from '../../src/jump/goals.ts';

const goal = (key: string, kind: Goal['kind'], name: string, where = ''): Goal => ({ key, kind, name, where, icon: 'table', to: { page: 'home' } });
const GOALS = [
  goal('base', 'base', 'Sales', 'Studio'), goal('deals', 'table', 'Deals', 'Sales'), goal('won', 'view', 'Deals that are won', 'Deals'), goal('board', 'interface', 'Our deals', 'Sales'),
  goal('cafe', 'table', 'Cafés in Straßburg', 'Trips'), goal('old', 'table', 'Ideals', 'Notes'), goal('tasks', 'table', 'Tasks', 'Sales'), goal('more', 'table', 'Tasks', 'Hiring'),
];
const found = (text: string, last: string[] = []): string[] => findGoals(GOALS, text, last).map(({ key }) => key);

it('the best name comes first: the whole one, then how it begins, then a word of it, then any part', () => {
  expect(found('deals')).toEqual(['deals', 'won', 'board', 'old']);
});
it('accents, big letters and ß are no hurdle, and nothing is typed in vain', () => {
  expect([found('CAFES'), found('strassburg'), found('  '), found('nothing like it')]).toEqual([['cafe'], ['cafe'], [], []]);
});
it('words can say where it is, in any order, and what was opened last wins among equals', () => {
  expect([found('hiring tas'), found('tasks'), found('tasks', ['more'])]).toEqual([['more'], ['tasks', 'more'], ['more', 'tasks']]);
});
