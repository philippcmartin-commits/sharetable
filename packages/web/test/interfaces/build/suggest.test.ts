import { describe, expect, it } from 'vitest';
import type { PageSummary } from '@sharetable/shared';
import { measureFields, sumFields } from '../../../src/interfaces/build/new/fitting.ts';
import { newItem, suggestPage, viewsFor } from '../../../src/interfaces/build/new/suggest.ts';
import type { SuggestedType } from '../../../src/interfaces/build/new/suggest.ts';
import { base, clients, jobs, shownIn, view } from './invented.ts';

const suggest = (kind: SuggestedType, table = jobs, from = viewsFor(table)[0] ?? null) => suggestPage({ kind, table, view: from }, 'Name', base,
  [{ id: 'pag1' }, { id: 'pag2' }] as unknown as PageSummary[]);

describe('a new page begins with something useful', () => {
  it('a list like the first view for everybody: its fields, its look, and filters for what has choices', () => {
    const page = suggest('list');
    expect(shownIn(page as never)).toBe('title state client nr hours budget due files');
    expect(page).toMatchObject({ layout: { as: 'kanban', stackFieldId: 'state' }, userFilters: ['state'], search: true, buttons: [], source: { allowCreate: false, allowDelete: false,
      allowComments: false } });
  });
  it('nobody can change anything yet', () => {
    for (const kind of ['list', 'record', 'dashboard'] as const) expect(JSON.stringify(suggest(kind))).not.toContain('"editable":true');
  });
  it('takes conditions and order of the view along, so that it does not show more than it', () => {
    const from = view('open', { type: 'timeline', startFieldId: 'due', endFieldId: 'due', group: [], filter: { match: 'all', items: [{ fieldId: 'notes', operator: 'isEmpty' }] },
      sort: [{ fieldId: 'hours', direction: 'desc' }], fields: jobs.fields.map(({ id }) => ({ fieldId: id, hidden: String(id) !== 'title' })) });
    const page = suggest('list', jobs, from as never);
    expect(page).toMatchObject({ layout: { as: 'calendar', startFieldId: 'due', endFieldId: 'due' }, source: { filter: { items: [{ fieldId: 'notes' }] }, sort: [{ fieldId: 'hours' }] } });
    expect(shownIn(page as never)).toBe('title due (notes) (hours)');
  });
  it('a dashboard counts, adds up money and not running numbers, and has a chart for choices and one for dates', () => {
    const page = suggest('dashboard');
    if (page?.type !== 'dashboard') throw new Error('No dashboard');
    expect(page.items.map((item) => `${item.kind} ${item.title} ${item.width}`)).toEqual(['number Jobs 6', 'number Budget 6', 'chart Jobs by State 6', 'chart Budget by month 6', 'list Jobs 12']);
    expect(page.items[3]).toMatchObject({ measure: { how: 'sum', fieldId: 'budget' }, groupBy: 'due', interval: 'month' });
    expect(shownIn(page, 1)).toBe('(budget)');
  });
  it('a dashboard of a table with only a name still counts and lists', () => {
    const page = suggest('dashboard', clients);
    expect(page?.type === 'dashboard' && page.items.map((item) => `${item.kind} ${item.width}`)).toEqual(['number 12', 'list 12']);
  });
  it('a form asks what can be answered, and no link, because nobody has said yet what can be chosen', () => {
    const page = suggest('form');
    expect(page?.type === 'form' && page.fields.map(({ fieldId }) => fieldId)).toEqual(['title', 'state', 'hours', 'budget', 'due', 'notes', 'files']);
    expect(page).toMatchObject({ title: 'Name' });
  });
  it('an overview leads to all pages, and needs no table', () => {
    expect(suggestPage({ kind: 'overview', table: null, view: null }, 'Name', base, [{ id: 'pag1' }] as never)).toMatchObject({ pageIds: ['pag1'] });
    expect(suggestPage({ kind: 'list', table: null, view: null }, 'Name', base, [])).toBeNull();
  });
});

describe('one more item', () => {
  it('a chart of what has choices, of dates by month, and none where nothing makes groups', () => {
    expect(newItem('chart', jobs, base)).toMatchObject({ groupBy: 'state', interval: null });
    expect(newItem('chart', { ...jobs, fields: jobs.fields.filter(({ id }) => String(id) !== 'state') }, base)).toMatchObject({ groupBy: 'due', interval: 'month' });
    expect(newItem('chart', { ...jobs, fields: jobs.fields.filter(({ id }) => String(id) === 'notes' || String(id) === 'files') }, base)).toBeNull();
  });
  it('measures only what has numbers, and dates only outside of a chart', () => {
    const ids = (how: 'sum' | 'min', isChart: boolean) => measureFields(jobs, base, how, isChart).map(({ id }) => id);
    expect(ids('sum', false)).toEqual(['nr', 'hours', 'budget']);
    expect(ids('min', false)).toEqual(['nr', 'hours', 'budget', 'due']);
    expect(ids('min', true)).toEqual(['nr', 'hours', 'budget']);
    expect(sumFields(jobs, base).map(({ id }) => id)).toEqual(['budget', 'hours']);
  });
});
