import { describe, expect, it } from 'vitest';
import type { BaseDescription, Id, TableDescription } from '@toastable/shared';
import { beginWith, bodyOf, viewsOf, withField, withView } from '../../../src/interfaces/share/tables/draft.ts';
import { changesText, rightsText } from '../../../src/interfaces/share/links/linkWords.ts';

const id = <T extends string>(text: string): T => text as T;
const field = (name: string, type = 'text') => ({ id: name, name, type, access: 'editable', options: {} });
const view = (name: string, config: object | null, state = 'complete') => ({ id: name, name, personal: false, locked: false, revision: '1', state, config });
const shown = (...fields: [string, boolean][]) => fields.map(([fieldId, hidden]) => ({ fieldId, hidden }));
const jobs = {
  id: 'jobs', name: 'Jobs', description: '', permissions: ['record.read'], primaryFieldId: 'name', fields: [field('name'), field('stage'), field('go', 'button'), field('wage'), field('site')],
  views: [view('open', { type: 'grid', fields: shown(['site', false], ['name', false], ['go', false], ['stage', true]) }), view('ask', { type: 'form' }), view('half', { type: 'grid', fields: [] }, 'partial'), view('old', null, 'broken')],
} as unknown as TableDescription;
const base = { id: 'app', name: 'Shop', permissions: [], tables: [jobs, { ...jobs, id: 'secret', permissions: [], views: [] }] } as unknown as BaseDescription;
const ruled = [id<Id<'field'>>('wage')];
const first = () => { const [draft] = beginWith(base, null, ruled); if (!draft) throw new Error('No table'); return draft; };

describe('what is suggested', () => {
  it('is every table that somebody can read, without buttons and without what a rule hides', () => {
    expect(beginWith(base, null, ruled)).toEqual([{ tableId: 'jobs', isChosen: true, viewId: null, fields: ['name', 'stage', 'site'] }]);
    expect(beginWith(base, id('jobs'), []).map(({ fields }) => fields)).toEqual([['name', 'stage', 'wage', 'site']]);
  });
  it('is with a view what it shows, in its order', () => {
    expect(viewsOf(jobs).map(({ name }) => name)).toEqual(['open']);
    expect(withView(first(), jobs, id('open'), ruled)).toMatchObject({ viewId: 'open', fields: ['site', 'name'] });
    expect(withView(first(), jobs, null, ruled).fields).toEqual(['name', 'stage', 'site']);
  });
  it('takes a field that somebody ticks to where it belongs', () => {
    const without = withField(first(), jobs, id('stage'), false);
    expect(without.fields).toEqual(['name', 'site']);
    expect(withField(without, jobs, id('stage'), true).fields).toEqual(['name', 'stage', 'site']);
    expect(withField(first(), jobs, id('wage'), true).fields).toEqual(['name', 'stage', 'wage', 'site']);
  });
});
describe('what is sent', () => {
  const rights = { mayChange: true, mayCreate: true, mayDelete: false };
  it('is what was chosen and nothing of the rest', () => {
    const other = { ...first(), tableId: id<Id<'table'>>('other'), isChosen: false };
    expect(bodyOf(' Shop ', [first(), other], rights)).toEqual({ name: 'Shop', tables: [{ tableId: 'jobs', viewId: null, fieldIds: ['name', 'stage', 'site'] }], ...rights });
  });
  it('is nothing while something is missing', () => {
    expect(bodyOf(' ', [first()], rights)).toBeNull();
    expect(bodyOf('Shop', [{ ...first(), isChosen: false }], rights)).toBeNull();
    expect(bodyOf('Shop', [{ ...first(), fields: [] }], rights)).toBeNull();
  });
});
it('says in words what people can change', () => {
  expect(changesText({ fields: [], create: false, delete: false })).toEqual([]);
  expect(changesText({ fields: ['Stage', 'Site'], create: true, delete: true })).toEqual(['They fill in Stage and Site.', 'They create records.', 'They move records to the trash.']);
  expect([rightsText({ mayChange: false, mayDelete: false }), rightsText({ mayChange: true, mayDelete: false }), rightsText({ mayChange: true, mayDelete: true })])
    .toEqual([null, 'People can change something.', 'People can change something and move records to the trash.']);
});
