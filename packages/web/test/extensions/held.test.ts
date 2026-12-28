import { describe, expect, it } from 'vitest';
import type { PageView } from '@sharetable/shared';
import { doorIn } from '../../src/api/door.ts';
import { heldInBase, heldOnPage, shapeOf, surroundingsOf } from '../../src/extensions/frame/held.ts';
import { onlyReading, previewUse } from '../../src/extensions/workshop/preview/previewUse.ts';
import { base, use, when } from './fakeBase.ts';
import { needs, TASKS } from './needs.ts';

const FIELDS = { title: ['fldTitle'], hours: ['fldHours'], sum: ['fldSum'] };
const all = use(FIELDS, [{ fieldId: 'fldTitle', editable: true }, { fieldId: 'fldHours' }, { fieldId: 'fldSum', editable: true }, { fieldId: 'fldState', editable: true }], { allowCreate: true, allowDelete: true });

describe('what an extension gets in a base', () => {
  it('may write only what is chosen, allowed and can be written', () => { expect([...heldInBase(base(), all)['tasks']?.editable ?? []]).toEqual(['fldTitle']); });
  it('may do only what the place allows and the person may do', () => {
    expect(heldInBase(base(), all)['tasks']?.may).toEqual(['create', 'update', 'delete']);
    expect(heldInBase(base(['record.read', 'record.update']), all)['tasks']?.may).toEqual(['update']);
    expect(heldInBase(base(), use(FIELDS, [{ fieldId: 'fldTitle' }]))['tasks']?.may).toEqual([]);
    expect(heldInBase(base(['record.create']), all)).toEqual({});
  });
  it('is closed as a whole if a condition needs a field that is not there', () => {
    expect(heldInBase(base(), use(FIELDS, [{ fieldId: 'fldTitle' }], { filter: when(['fldGone', 'is', 'x']) }))).toEqual({});
  });
  it('begins anew with another field, and not with another right', () => {
    const shape = shapeOf(heldInBase(base(), all));
    expect(shapeOf(heldInBase(base(['record.read']), all))).toBe(shape);
    expect(shapeOf(heldInBase(base(), use({ title: ['fldState'] }, [{ fieldId: 'fldState' }])))).not.toBe(shape);
  });
  it('is told to the frame without fields that were not chosen', () => {
    const told = JSON.stringify(surroundingsOf(heldInBase(base(), all), needs([TASKS]), { settings: {}, person: { id: 'usr1', name: 'Ada' }, theme: 'light', timeZone: 'UTC' }));
    expect(told).toContain('fldTitle');
    expect(told).not.toMatch(/fldSecret|fldState|tblTasks/);
  });
});

describe('what an extension gets on a page', () => {
  const [table] = base().tables;
  const page = (...items: number[]) => ({ id: 'pagA', interfaceId: 'itfA', baseId: 'appA', name: 'Page', timeZone: 'UTC', parts: items.map((item) => ({ item, unseen: [], table })) }) as unknown as PageView;
  const two = { type: 'extension', description: '', ...all, sources: [...all.sources, ...all.sources.map((one) => ({ ...one, key: 'more' }))] } as unknown as Parameters<typeof heldOnPage>[1];
  it('goes through the door of its table, so that the server holds it as well', () => {
    const held = heldOnPage(page(0, 1), two, false);
    expect(Object.entries(held).map(([key, one]) => [key, doorIn(one.base.id)])).toEqual([['tasks', 0], ['more', 1]].map(([key, item]) => [key, { baseId: 'appA', interfaceId: 'itfA', pageId: 'pagA', item, isDraft: false }]));
    expect(held['tasks']).toMatchObject({ may: ['create', 'update', 'delete'], editable: new Set(['fldTitle']) });
  });
  it('is nothing of a table that the server leaves out for this person', () => { expect(Object.keys(heldOnPage(page(1), two, false))).toEqual(['more']); });
});

describe('the preview of somebody who writes one', () => {
  const asked = needs([{ ...TASKS, may: ['update'] }]);
  it('allows what the extension asks for and nothing else, and reads only until the author says otherwise', () => {
    const held = heldInBase(base(), previewUse(null, 'extA', asked, base()));
    expect(held['tasks']).toMatchObject({ may: ['update'] });
    expect([...held['tasks']?.editable ?? []].toSorted()).toEqual(['fldHours', 'fldTitle']);
    expect(onlyReading(held)['tasks']).toMatchObject({ may: [], editable: new Set() });
  });
  it('keeps what was chosen, as far as it still fits, and guesses the rest', () => {
    const before = use({ title: ['fldState'], gone: ['fldSecret'], hours: ['fldNoMore'] }, [{ fieldId: 'fldState' }, { fieldId: 'fldSecret' }], { filter: when(['fldHours', 'gt', 1]) });
    expect(previewUse(before, 'extA', asked, base()).sources).toMatchObject([{ fields: { title: ['fldState'], hours: ['fldHours'] }, source: { filter: { items: [{ fieldId: 'fldHours' }] } } }]);
    expect(previewUse(use({ title: ['fldX'] }, [], {}, 'tblGone'), 'extA', asked, base()).sources).toMatchObject([{ source: { tableId: 'tblTasks' } }]);
  });
});
