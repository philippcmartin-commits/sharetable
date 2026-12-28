import type { BaseDescription, SyncView, TableDescription } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { linkingItems, whyNotReal } from '../../src/syncs/linking/items.ts';
import type { Linking } from '../../src/syncs/linking/items.ts';
import { fieldsWith, otherNames } from '../../src/syncs/linking/realLink.ts';

const from = { baseId: 'appS', baseName: 'Work', tableId: 'tblS', tableName: 'Tasks' };
const table = (more: object = {}, permissions: readonly string[] = ['access.manage', 'schema.manage']) => ({
  id: 'tblC', primaryFieldId: 'fldName', permissions, fields: [],
  sync: { id: 'sncA', state: 'on', from, names: [{ fieldId: 'fldOwn', namesFieldId: 'fldNames', makes: true }], fields: [{ fieldId: 'fldName', goesBack: true, isNames: true }, { fieldId: 'fldNames', goesBack: false, isNames: true }, { fieldId: 'fldPlain', goesBack: false }], ...more },
}) as unknown as TableDescription;
const asked = (one: TableDescription, id: string): Linking[] => { const found: Linking[] = []; for (const item of linkingItems(one, { id } as { id: `fld${string}` }, (what) => found.push(what))) if (!item.why) item.onSelect(); return found; };

describe('what can be done with links in a copy', () => {
  it('names can become links, or be linked here, and a link that follows them can stop', () => {
    expect([asked(table(), 'fldNames'), asked(table(), 'fldPlain'), asked(table(), 'fldOwn')]).toEqual([['real', 'names', 'plain'], ['plain'], ['stop', 'plain']]);
    expect(asked({ ...table(), sync: undefined } as unknown as TableDescription, 'fldNames')).toEqual([]);
  });
  it('the field that names the records stays a text, and a base that is closed offers nothing', () => {
    expect(asked(table(), 'fldName')).toEqual(['names', 'plain']);
    expect(asked(table({ from: null }), 'fldNames')).toEqual(['names', 'plain']);
    expect([whyNotReal(table(), 'fldName'), whyNotReal(table({ from: null }), 'fldNames')].every(Boolean)).toBe(true);
  });
  it('only a link of one\'s own is offered to somebody who doesn\'t manage access', () => {
    expect([asked(table({}, ['schema.manage']), 'fldNames'), asked(table({}, ['schema.manage']), 'fldOwn')]).toEqual([['plain'], ['plain']]);
  });
});

describe('names that become a link', () => {
  let source: BaseDescription;
  const sync = (more: object = {}) => ({ id: 'sncA', direction: 'in', isMine: true, state: 'on', source: from, copy: { tableName: 'Copy' }, fields: [
    { sourceFieldId: 'fldA', fieldId: 'fldNames', how: 'names', goesBack: false }, { sourceFieldId: 'fldB', fieldId: 'fldOther', how: 'names', goesBack: false },
    { sourceFieldId: 'fldT', fieldId: 'fldName', how: 'same', goesBack: true }, { sourceFieldId: null, fieldId: 'fldGone', how: 'same', goesBack: true },
  ], ...more }) as unknown as SyncView;
  beforeAll(() => {
    const link = (id: string, name: string, tableId: string) => ({ id, name, type: 'link', options: { tableId } });
    source = { id: 'appS', tables: [{ id: 'tblS', fields: [link('fldA', 'For', 'tblF'), link('fldB', 'Paid by', 'tblF'), link('fldD', 'Team', 'tblX'), { id: 'fldT', name: 'Title', type: 'text', options: {} }] }] } as unknown as BaseDescription;
  });
  it('sends every field as it is, and always says whether the link goes back', () => {
    expect(fieldsWith(sync(), 'fldA', false)).toEqual([{ fieldId: 'fldA', goesBack: false }, { fieldId: 'fldB', goesBack: false }, { fieldId: 'fldT', goesBack: true }]);
    expect(fieldsWith(sync(), 'fldA', true)[0]).toEqual({ fieldId: 'fldA', goesBack: true });
  });
  it('says which others become links at the same moment', () => {
    const others = (...syncs: SyncView[]) => otherNames(syncs, syncs[0]!, source, 'tblF', 'fldA');
    expect(others(sync())).toEqual(['"Paid by" (Copy)']);
    const second = { id: 'sncB', copy: { tableName: 'Second' } };
    expect(others(sync(), sync(second))).toEqual(['"Paid by" (Copy)', '"For" (Second)', '"Paid by" (Second)']);
    for (const other of [{ isMine: false }, { state: 'paused' }, { direction: 'out' }]) expect(others(sync(), sync({ ...second, ...other }))).toEqual(['"Paid by" (Copy)']);
  });
});
