import { pageConfigSchema } from '@toastable/shared';
import { describe, expect, it } from 'vitest';
import type { PageConfig } from '@toastable/shared';
import { placeOf, problemsIn } from '../../../src/interfaces/build/draft/places.ts';
import { shownPage } from '../../../src/interfaces/build/draft/shownPage.ts';
import { partAt, settled, stillUsing, withoutField, withPart } from '../../../src/interfaces/build/draft/used.ts';
import type { Part } from '../../../src/interfaces/build/draft/used.ts';
import { base, chart, dashboard, listPage, number, shownIn, source, text, when } from './invented.ts';

/** The words of the server about a page, with IDs as they really look. */
const refusals = (config: PageConfig): string[] => {
  const real = JSON.stringify(config).replace(/"(title|state|client|nr|hours|budget|due|notes|files)"(?!:)/g, (_, name: string) => `"fld${name.padEnd(14, 'x')}"`).replace(/"tableId":"\w+"/g,
    '"tableId":"tblxxxxxxxxxxxxxx"');
  const read = pageConfigSchema.safeParse(JSON.parse(real));
  return read.success ? [] : read.error.issues.map(({ message }) => message);
};

describe('the list of fields follows what is used', () => {
  const everything = listPage(source(['title'], { filter: when('hours'), sort: [{ fieldId: 'due', direction: 'asc' }] }), {
    layout: { as: 'kanban', stackFieldId: 'state', coverFieldId: 'files' }, userFilters: ['client'], color: { by: 'conditions', rules: [{ filter: when('budget'), color: 'red' }] } });
  it('adds what is missing, shown only where the page shows it anyway', () => {
    expect(refusals(everything)).not.toEqual([]);
    const page = settled(everything);
    expect(shownIn(page)).toBe('title state files client (hours) (due) (budget)');
    expect(refusals(page)).toEqual([]);
  });
  it('takes in what a button writes and its condition, and lets a button go on without a field that is taken away', () => {
    const page = settled(listPage(source(['title']), { buttons: [{ id: 'a', label: 'Finish', set: [{ fieldId: 'state', to: null }, { fieldId: 'due', to: { is: 'now' } }], showIf: when('hours') }] }));
    expect(shownIn(page)).toBe('title (state) (due) (hours)');
    const without = withoutField(page as Part, 'due' as never) as unknown as { buttons: { set: { fieldId: string }[] }[] };
    expect(without.buttons[0]?.set.map(({ fieldId }) => fieldId)).toEqual(['state']);
  });
  it('shows a field that was only used before, as soon as the page shows it by its layout', () => {
    expect(shownIn(settled(listPage(source([{ fieldId: 'state', shown: false }, 'title']), { layout: { as: 'kanban', stackFieldId: 'state', coverFieldId: null } })))).toBe('state title');
  });
  it('takes out what was only there for a use that is gone, and leaves what is shown', () => {
    expect(shownIn(settled(listPage(source(['title', { fieldId: 'hours', shown: false }, 'notes']))))).toBe('title notes');
  });
  it('does the same for each part of a dashboard', () => {
    const page = settled(dashboard(text('Hello'), number('Budget', source([]), 'budget'), chart(source(['title']), { groupBy: 'due', splitBy: 'state', interval: 'month', measure: { how: 'sum',
      fieldId: 'hours' } })));
    expect([shownIn(page, 1), shownIn(page, 2)]).toEqual(['(budget)', 'title (hours) (due) (state)']);
    expect(refusals(page)).toEqual([]);
  });
  it('takes a field out of the rows of an open record with it, and leaves the rest where it is', () => {
    const rows = [['title', 'notes'], ['hours'], ['due', 'state']];
    const page = settled(listPage(source(['title', { fieldId: 'notes', shown: false }, { fieldId: 'hours', shown: false }, 'due', 'state'], { rows, filter: when('hours') })));
    expect((page as unknown as { source: { rows: unknown } }).source.rows).toEqual([['title'], ['due', 'state']]);
    expect(settled(page)).toBe(page);
    expect(JSON.stringify(settled(listPage(source([{ fieldId: 'notes', shown: false }, 'due'], { rows: [['notes']] }))))).not.toContain('rows');
  });
  it('keeps the same page if nothing is missing, so that nothing is saved for it', () => {
    const page = settled(everything);
    expect(settled(page)).toBe(page);
  });
});

describe('a deleted field is taken out', () => {
  const uses = listPage(source(['title', 'state'], { sort: [{ fieldId: 'state', direction: 'asc' }] }), { layout: { as: 'grid', group: [{ fieldId: 'state', direction: 'asc' }], rowHeight: 'short' },
    userFilters: ['state'], color: { by: 'option', fieldId: 'state' } });
  it('everywhere it only changes how the page looks', () => {
    const page = settled(withoutField(uses, 'state' as never));
    expect(shownIn(page)).toBe('title');
    expect(JSON.stringify(page)).not.toContain('state');
  });
  it('but not out of a condition, because that would show more records', () => {
    const page = settled(withoutField(listPage(source(['title', 'state'], { filter: when('state') })), 'state' as never));
    expect(shownIn(page)).toBe('title (state)');
    expect(page).toMatchObject({ source: { filter: when('state') } });
  });
  it('out of the second groups of a chart', () => {
    expect(withoutField(chart(source(['title']), { splitBy: 'client' }) as Part, 'client' as never)).toMatchObject({ splitBy: null, groupBy: 'state' });
  });
});

describe('what still needs a deleted field', () => {
  it('is said where nothing can be left out: conditions, and what a layout or chart is made of', () => {
    const uses = (part: Part, id = 'state') => stillUsing(part, id as never);
    const board = { as: 'kanban', stackFieldId: 'state', coverFieldId: 'files' };
    expect(uses(listPage(source(['title', 'state']), { layout: board }))).toBe('the stacks');
    expect(uses(listPage(source(['due']), { layout: { as: 'calendar', startFieldId: 'due', endFieldId: null } }), 'due')).toBe('the calendar');
    expect(uses(listPage(source(['title']), { color: { by: 'conditions', rules: [{ filter: when('state'), color: 'red' }] } }))).toBe('the colours');
    expect(uses(chart(source(['title'])) as Part)).toBe('the groups');
    expect(uses(listPage(source(['state'], { filter: when('state') }), { layout: board }))).toBe('the conditions');
    // These can go.
    expect(uses(listPage(source(['title', 'state']), { userFilters: ['state'], color: { by: 'option', fieldId: 'state' }, layout: { as: 'grid', group: [{ fieldId: 'state', direction: 'asc' }], rowHeight: 'short' } }))).toBeUndefined();
    expect(uses(listPage(source(['files']), { layout: board }), 'files')).toBeUndefined();
  });
});
describe('places', () => {
  const page = dashboard(number('Jobs', source([])), chart(source(['title', 'state'])));
  it('leads from a problem to its settings', () => {
    expect(placeOf(['items', 1, 'source', 'fields', 0], page)).toEqual({ item: 1, section: 'fields' });
    expect(placeOf(['items', 0, 'measure', 'fieldId'], page)).toEqual({ item: 0, section: 'chart' });
    expect(placeOf(['source', 'filter'], listPage(source([])))).toEqual({ item: null, section: 'records' });
    expect(placeOf(['layout', 'stackFieldId'], listPage(source([])))).toEqual({ item: null, section: 'layout' });
    expect(placeOf([], listPage(source([])))).toEqual({ item: null, section: 'about' });
  });
  it('says each thing once, with its item', () => {
    const twice = [{ path: ['items', 1, 'groupBy'], message: 'Missing' }, { path: ['items', 1, 'groupBy'], message: 'Missing' }];
    expect(problemsIn(twice, page, base).map(({ where, what }) => `${where} ${what}`)).toEqual(['Chart: Numbers Missing.']);
  });
  it('names the question of a form', () => {
    const form = { type: 'form', description: '', tableId: 'jobs', title: '', intro: '', thanks: '', sendLabel: '', again: true, mayPrefill: false,
      fields: [{ fieldId: 'client' }] } as unknown as PageConfig;
    expect(problemsIn([{ path: ['fields', 0], message: 'A condition has to say which' }], form, base)[0]?.what).toBe('“Client”: A condition has to say which.');
  });
  it('changes one part and leaves the others', () => {
    const next = withPart(page, 1, { shape: 'pie' });
    expect(partAt(next, 1)).toMatchObject({ shape: 'pie' });
    expect(partAt(next, 0)).toBe(partAt(page, 0));
    expect(partAt(page, null)).toBeNull();
  });
});

describe('what is drawn while building', () => {
  const saved = dashboard(number('Jobs', source([])), chart(source(['title', 'state'])));
  const page = { config: saved, revision: '4', parts: [] } as never;
  const drawn = (draft: PageConfig): PageConfig => shownPage(page, draft).config;
  it('texts and sizes at once', () => {
    const next = withPart(withPart(saved, 0, { title: 'All jobs', width: 7 }), 1, { height: 'high' });
    expect(drawn(next)).toBe(next);
  });
  it('the places of fields in an open record at once, because no other records are needed for them', () => {
    const list = listPage(source(['title', 'state']));
    const next = withPart(list, null, { source: { ...list.source, rows: [['state', 'title']] } });
    expect(shownPage({ config: list, revision: '4', parts: [] } as never, next).config).toBe(next);
  });
  it('another order or other numbers only once they are saved, so no chart has the numbers of another', () => {
    expect(drawn({ ...saved, items: saved.items.toReversed() })).toBe(saved);
    expect(drawn(withPart(saved, 1, { groupBy: 'client' }))).toBe(saved);
  });
});
