import type { FilterGroup, Id, Operand, Operator } from '../src/index.ts';

/** What a form asks, the same cases for the server (`packages/server/test/forms`) and the app (`packages/web/test/forms`). */
export interface Things {
  fields: Record<Key, Id<'field'>>;
  /** Options of `status` and `tags`, and two records of the linked table: "Quay north" and "Quay south". */ open: string; done: string; red: string; green: string; north: string; south: string;
}
export type Key = 'name' | 'notes' | 'hours' | 'status' | 'tags' | 'ready' | 'due' | 'stars' | 'project';
export interface FormCase { about: string; questions: { key: Key; showIf?: FilterGroup }[]; answers: Partial<Record<Key, unknown>>; /** Which of the answers count, because their question was asked. */ kept: Key[] }

export function formCases({ fields, open, done, red, green, north, south }: Things): FormCase[] {
  const on = (key: Key, operator: Operator, value?: Operand) => ({ fieldId: fields[key], operator, ...(value === undefined ? {} : { value }) });
  const all = (...items: FilterGroup['items']): FilterGroup => ({ match: 'all', items });
  const any = (...items: FilterGroup['items']): FilterGroup => ({ match: 'any', items });
  const day = (date: string): Operand => ({ mode: 'exactDate', date, timeZone: 'Europe/Berlin' });
  const chain = [{ key: 'status' }, { key: 'name', showIf: all(on('status', 'is', open)) }, { key: 'notes', showIf: all(on('name', 'contains', 'ROOF')) }, { key: 'hours', showIf: all(on('notes', 'isNotEmpty')) }] satisfies FormCase['questions'];
  const rest = { name: 'New roof', notes: 'Leaks', hours: 4 };
  const byHours = [{ key: 'hours' }, { key: 'name', showIf: all(on('hours', 'gte', 2.5)) }, { key: 'notes', showIf: all(on('hours', 'lt', 2.5)) }] satisfies FormCase['questions'];
  const byTags = [{ key: 'tags' }, { key: 'name', showIf: all(on('tags', 'hasAllOf', [red, green])) }, { key: 'notes', showIf: all(on('tags', 'hasNoneOf', [green])) }, { key: 'hours', showIf: all(on('tags', 'isExactly', [red])) }] satisfies FormCase['questions'];
  const byDay = [{ key: 'due' }, { key: 'name', showIf: all(on('due', 'lt', day('2026-12-25'))) }, { key: 'notes', showIf: all(on('due', 'gte', day('2026-12-25'))) }] satisfies FormCase['questions'];
  const byProject = [{ key: 'project' }, { key: 'name', showIf: all(on('project', 'contains', 'north')) }, { key: 'notes', showIf: all(on('project', 'hasAnyOf', [south])) }] satisfies FormCase['questions'];
  const nested = [{ key: 'ready' }, { key: 'stars' }, { key: 'name', showIf: any(on('ready', 'is', true), all(on('stars', 'gt', 3), on('stars', 'isNot', 5))) }] satisfies FormCase['questions'];
  const words = { name: 'A', notes: 'B' };
  return [
    { about: 'a chain, all of it', questions: chain, answers: { status: open, ...rest }, kept: ['status', 'name', 'notes', 'hours'] },
    { about: 'a chain that ends at its first link', questions: chain, answers: { status: done, ...rest }, kept: ['status'] },
    { about: 'a chain that ends in the middle', questions: chain, answers: { status: open, ...rest, name: 'Window' }, kept: ['status', 'name'] },
    { about: 'a chain that never begins', questions: chain, answers: rest, kept: [] },
    { about: 'an answer that was not asked for counts as empty', questions: [{ key: 'ready' }, { key: 'name', showIf: all(on('ready', 'is', true)) }, { key: 'notes', showIf: all(on('name', 'isEmpty')) }], answers: words, kept: ['notes'] },
    { about: 'a box without a tick is "not checked"', questions: [{ key: 'ready' }, { key: 'name', showIf: all(on('ready', 'is', false)) }], answers: { name: 'A' }, kept: ['name'] },
    { about: 'a number at the edge', questions: byHours, answers: { hours: 2.5, ...words }, kept: ['hours', 'name'] },
    { about: 'a number below it', questions: byHours, answers: { hours: 2.4, ...words }, kept: ['hours', 'notes'] },
    { about: 'no number is neither', questions: byHours, answers: words, kept: [] },
    { about: 'both choices', questions: byTags, answers: { tags: [green, red], ...words, hours: 1 }, kept: ['tags', 'name'] },
    { about: 'one choice', questions: byTags, answers: { tags: [red], ...words, hours: 1 }, kept: ['tags', 'notes', 'hours'] },
    { about: 'no choice', questions: byTags, answers: { ...words, hours: 1 }, kept: ['notes'] },
    { about: 'a day before', questions: byDay, answers: { due: '2026-12-24', ...words }, kept: ['due', 'name'] },
    { about: 'the day itself', questions: byDay, answers: { due: '2026-12-25', ...words }, kept: ['due', 'notes'] },
    { about: 'a record by its name', questions: byProject, answers: { project: [north], ...words }, kept: ['project', 'name'] },
    { about: 'a record itself', questions: byProject, answers: { project: [south], ...words }, kept: ['project', 'notes'] },
    { about: 'one of two', questions: nested, answers: { ready: true, name: 'A' }, kept: ['ready', 'name'] },
    { about: 'a group inside', questions: nested, answers: { stars: 4, name: 'A' }, kept: ['stars', 'name'] },
    { about: 'half of a group inside', questions: nested, answers: { stars: 5, name: 'A' }, kept: ['stars'] },
  ];
}
