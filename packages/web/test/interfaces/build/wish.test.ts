import { describe, expect, it } from 'vitest';
import type { FormConfig, Id, InterfaceSummary, PageSummary, RoleSummary } from '@toastable/shared';
import { formTopic } from '../../../src/interfaces/build/draft/formTopic.ts';
import { firstWish, nameFor, pageFor } from '../../../src/interfaces/build/new/wish.ts';
import { closedPages } from '../../../src/interfaces/build/publish/given.ts';
import { hasPublished, roleWords } from '../../../src/interfaces/share/roles.ts';
import { asViewConfig, layoutLike } from '../../../src/interfaces/build/settings/looks.ts';
import { base, clients, jobs, listPage, source } from './invented.ts';

const page = (id: string, isPublished: boolean): PageSummary => ({ id: id as Id<'page'>, name: id, type: 'list', building: { isPublished, hasChanges: false } });
describe('a new page', () => {
  it('begins with the table that was open, or the first one', () => {
    expect(firstWish(base, 'clients')).toMatchObject({ kind: 'list', tableId: 'clients' });
    expect(firstWish(base, 'gone')).toMatchObject({ kind: 'list', tableId: 'jobs' });
    expect(firstWish({ ...base, tables: [] })).toMatchObject({ kind: 'overview', tableId: null });
  });
  it('can be empty, also without a table', () => {
    const wish = { ...firstWish({ ...base, tables: [] }), kind: 'empty' } as const;
    expect(pageFor(wish, { ...base, tables: [] }, [])).toEqual({ name: 'Page', draft: { type: 'dashboard', description: '', items: [] } });
    expect(nameFor(wish, base, ['Page'])).toBe('Page 2');
  });
  it('has a name that nobody has, until somebody writes one', () => {
    const wish = firstWish(base);
    expect(nameFor(wish, base, ['jobs', 'Jobs 2'])).toBe('Jobs 3');
    expect(pageFor({ ...wish, name: '  Work ' }, base, [])?.name).toBe('Work');
    expect(pageFor({ ...wish, name: ' ' }, base, [])?.name).toBe('Jobs');
    expect(pageFor({ ...wish, tableId: 'gone' as Id<'table'> }, base, [])).toBeNull();
  });
});
describe('another layout', () => {
  it('begins with the first fields that fit, or says what is missing', () => {
    expect(layoutLike('kanban', jobs, base)).toEqual({ as: 'kanban', stackFieldId: 'state', coverFieldId: null });
    expect(layoutLike('calendar', jobs, base)).toMatchObject({ as: 'calendar', startFieldId: 'due' });
    expect(typeof layoutLike('kanban', clients, base)).toBe('string');
    expect(asViewConfig({ as: 'gallery', coverFieldId: null })).toMatchObject({ type: 'gallery', coverFieldId: null });
  });
});
describe('undo in a form', () => {
  const form = { title: 'Hello', intro: '', fields: [{ fieldId: 'title', label: '', required: false }, { fieldId: 'due', label: '', required: false }] } as unknown as FormConfig;
  const with1 = (changes: object) => ({ fields: form.fields.with(1, { ...form.fields[1], ...changes } as never) });
  it('takes letters of one text back together, and everything else one by one', () => {
    expect(formTopic(form, { title: 'Hello you' })).toBe('form title');
    expect(formTopic(form, with1({ label: 'When' }))).toBe('form due label');
    expect(formTopic(form, with1({ required: true }))).toBeNull();
    expect(formTopic(form, { fields: form.fields.map((field) => ({ ...field, label: 'Same' })) })).toBeNull();
    expect(formTopic(form, { fields: form.fields.slice(1) })).toBeNull();
    expect(formTopic(form, { fields: form.fields.toReversed() })).toBeNull();
  });
});
describe('what readers can\'t open yet', () => {
  it('names pages that this one leads to', () => {
    const others = [page('one', false), page('two', true), page('three', false)];
    expect(closedPages(listPage(source(['title'], { detailPageId: 'one' })), others).map(({ id }) => id)).toEqual(['one']);
    expect(closedPages({ type: 'overview', description: '', text: '', pageIds: ['two', 'three'] as string[] as Id<'page'>[] }, others).map(({ id }) => id)).toEqual(['three']);
  });
  it('an interface without a published page', () => {
    const inside = (...pages: PageSummary[]) => ({ pages }) as Pick<InterfaceSummary, 'pages'>;
    expect([hasPublished(inside()), hasPublished(inside(page('one', false))), hasPublished(inside(page('one', false), page('two', true)))]).toEqual([false, false, true]);
  });
});
describe('roles on an interface', () => {
  const roles = [{ id: 'viewer', name: 'Viewer', permissions: ['record.read'] }, { id: 'editor', name: 'Editor', permissions: ['record.read', 'record.update'] }, { id: 'none', name: 'None',
    permissions: [] }] as unknown as RoleSummary[];
  it('says what a role is good for', () => {
    expect(roles.map(roleWords)).toEqual(['They can only read the pages.', 'They can read the pages and change what a page allows.', 'With this role they can\'t open it.']);
  });
});
