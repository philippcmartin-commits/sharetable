import { describe, expect, it } from 'vitest';
import type { UsableExtension } from '@sharetable/shared';
import { firstGap, suggestUse, versionOf, withSource, withVersion } from '../../src/extensions/choosing/chosen.ts';
import { newNeeds, otherNeeds } from '../../src/extensions/choosing/needsWords.ts';
import { changesFor } from '../../src/interfaces/build/publish/changes.ts';
import { partsIn } from '../../src/interfaces/build/publish/given.ts';
import { firstWish, pageFor } from '../../src/interfaces/build/new/wish.ts';
import { base, use, when } from './fakeBase.ts';
import { needs, TASKS } from './needs.ts';

const asked = needs([TASKS]);
const suggested = suggestUse('extA', 1, asked, base());

describe('what is suggested for an extension', () => {
  it('fits by type and name, and only reads', () => {
    expect(suggested.sources).toMatchObject([{ key: 'tasks', fields: { title: ['fldTitle'], hours: ['fldHours'] }, source: { tableId: 'tblTasks', allowCreate: false, allowDelete: false } }]);
    expect(suggested.sources[0]?.source.fields.some(({ editable }) => editable)).toBe(false);
  });
  it('gives nothing out that the extension can do without, unless a field is called like that', () => {
    expect(suggested.sources[0]?.fields).not.toHaveProperty('secret');
    const named = needs([{ ...TASKS, fields: [{ key: 'state', label: 'Name of fldState', optional: true }] }]);
    expect(suggestUse('extA', 1, named, base()).sources[0]?.fields).toEqual({ state: ['fldState'] });
  });
  it('is nothing if no table fits, and then says what is missing', () => {
    const other = needs([{ ...TASKS, fields: [{ key: 'day', label: 'Day', types: ['date'] }] }]);
    expect(suggestUse('extA', 1, other, base()).sources).toEqual([]);
    expect(firstGap(suggestUse('extA', 1, other, base()), other, base())).toBe('Choose a table for “Tasks”.');
    expect(firstGap(suggested, asked, base())).toBeNull();
    expect(firstGap(use({ title: ['fldTitle'] }, [{ fieldId: 'fldTitle' }]), asked, base())).toBe('Choose a field for “Effort”.');
  });
  it('becomes a page of an interface', () => {
    const extension = { id: 'extA', name: 'Board', newest: 1, manifest: asked } as unknown as UsableExtension;
    expect(pageFor({ ...firstWish(base()), kind: 'extension', extension }, base(), [])).toMatchObject({ name: 'Board', draft: { type: 'extension', extensionId: 'extA', version: 1, sources: [{ key: 'tasks' }] } });
    expect(pageFor({ ...firstWish(base()), kind: 'extension' }, base(), [])).toMatchObject({ draft: { type: 'extension', extensionId: null, sources: [] } });
  });
});

describe('a connection that changes', () => {
  const all = use({ title: ['fldTitle'], hours: ['fldHours'] }, [{ fieldId: 'fldTitle', editable: true }, { fieldId: 'fldHours', editable: true }], { allowCreate: true, allowDelete: true });
  it('lists exactly the fields that stand for something, and unseen those that conditions use', () => {
    const [one] = all.sources;
    if (!one) throw new Error('There is one');
    const next = withSource(all, 'tasks', { ...one, fields: { title: ['fldTitle'] as never }, source: { ...one.source, filter: when(['fldSecret', 'is', 'x']) as never } });
    expect(next.sources[0]?.source.fields).toMatchObject([{ fieldId: 'fldTitle', editable: true, shown: true }, { fieldId: 'fldSecret', editable: false, shown: false }]);
  });
  it('loses with another version what that one does not ask for, and gains nothing', () => {
    const less = withVersion(all, 2, needs([{ ...TASKS, may: [], fields: TASKS.fields.slice(0, 1) }]));
    expect(less).toMatchObject({ version: 2, sources: [{ fields: { title: ['fldTitle'] }, source: { allowCreate: false, allowDelete: false, fields: [{ fieldId: 'fldTitle', editable: false }] } }] });
    expect(less.sources[0]?.fields).not.toHaveProperty('hours');
    const more = withVersion(use({ title: ['fldTitle'] }, [{ fieldId: 'fldTitle' }]), 2, needs([{ ...TASKS, may: ['create', 'update', 'delete'] }]));
    expect(more.sources).toMatchObject([{ source: { allowCreate: false, allowDelete: false, fields: [{ fieldId: 'fldTitle', editable: false }] } }]);
    expect(withVersion(all, 2, needs([])).sources).toEqual([]);
  });
  it('knows the newest version, whatever the order', () => {
    const versions = [{ version: 2 }, { version: 10 }, { version: 9 }];
    expect(versionOf({ version: 'newest' }, versions)).toEqual({ version: 10 });
    expect(versionOf({ version: 9 }, versions)).toEqual({ version: 9 });
    expect(versionOf({ version: 3 }, versions)).toBeUndefined();
  });
});

describe('what a new version asks for', () => {
  const before = asked.needs;
  it('names every table, field and right that is new', () => {
    const after = needs([{ ...TASKS, may: ['create', 'update', 'delete'], fields: [...TASKS.fields.slice(0, 2), { key: 'secret', label: 'Notes' }, { key: 'who', label: 'Who', types: ['link'] }] }, { key: 'people', label: 'People', fields: [] }]).needs;
    expect(newNeeds(before, after)).toEqual(['It can no longer do without “Notes” of “Tasks”.', 'It needs a field for “Who” of “Tasks”.', 'It would like to delete records of “Tasks”.', 'It needs a table for “People”.']);
    expect(newNeeds(after, before)).toEqual([]);
    expect(otherNeeds(after, before)).toEqual(['It has no more use for “Who” of “Tasks”.', 'It asks for less in “Tasks”.', 'It has no more use for a table for “People”.']);
  });
  it('says everything if there was none before', () => {
    expect(newNeeds(null, before)).toHaveLength(6);
    expect(newNeeds(before, before)).toEqual([]);
  });
});

describe('before a page with an extension is published', () => {
  const page = (more: object) => ({ type: 'extension', description: '', ...suggested, ...more }) as never;
  it('counts what the extension gets as something that readers get', () => { expect(partsIn(page({})).map(({ source }) => source.tableId)).toEqual(['tblTasks']); });
  it('says that it is another extension, another version, or has other settings', () => {
    expect(changesFor(page({}), page({ extensionId: 'extB' }), base())).toContain('Another extension draws the page.');
    expect(changesFor(page({}), page({ version: 2 }), base())).toContain('It uses version 2 of the extension.');
    expect(changesFor(page({}), page({ version: 'newest' }), base())).toContain('From now on it always uses the newest version of the extension.');
    expect(changesFor(page({}), page({ settings: { days: 3 } }), base())).toContain('The extension has other settings.');
  });
});
