import { describe, expect, it } from 'vitest';
import type { FilterGroup, PageSource, PageView } from '@sharetable/shared';
import { doorIn } from '../../src/api/door.ts';
import { pageButtonIn } from '../../src/clicks/pageButtons.ts';
import { PLAIN, tableOnPage } from '../../src/interfaces/records/pageRecords.ts';
import type { Looks } from '../../src/interfaces/records/pageRecords.ts';
import { askFor } from '../../src/table/viewConfig.ts';

const field = (id: string, type = 'text') => ({ id, tableId: 'tblA', name: id, type, options: {}, access: 'readOnly' });
const part = (item: number | null, ...fields: object[]) => ({ item, unseen: [], table: { id: 'tblA', name: 'Page', permissions: ['record.read'], primaryFieldId: 'fldName', fields, views: [] } });
const page = (...parts: object[]) => ({ id: 'pagA', interfaceId: 'itfA', baseId: 'appA', timeZone: 'Europe/Berlin', parts }) as unknown as PageView;
const source = (fields: [string, boolean?][], more: object = {}) =>
  ({ tableId: 'tblA', filter: null, sort: [], fields: fields.map(([fieldId, shown = true]) => ({ fieldId, shown, editable: false, linkChoices: null })), ...more }) as unknown as PageSource;
const all = (...items: unknown[]) => ({ match: 'all', items }) as unknown as FilterGroup;
const is = (fieldId: string, value: string) => ({ fieldId, operator: 'is', value });
const whole = page(part(null, field('fldName'), field('fldState', 'singleSelect'), field('fldSum', 'number')));
const make = (from: PageSource, more: Partial<Parameters<typeof tableOnPage>[0]> = {}) => {
  const made = tableOnPage({ page: whole, isDraft: false, item: null, name: 'Page', source: from, looks: PLAIN, ...more });
  if (!made) throw new Error('nothing');
  return made;
};
const asked = ({ table, view, config }: ReturnType<typeof make>) => askFor(table, view, config, table.fields.map(({ id }) => id), '').ask;

describe('a page as a table', () => {
  it('has the shown fields in the order of the page, and stands behind the door of its part', () => {
    const { table, base, view } = make(source([['fldState'], ['fldSum', false], ['fldGone'], ['fldName']]));
    expect(table.fields.map(({ id }) => id)).toEqual(['fldState', 'fldName']);
    expect(doorIn(base.id)).toEqual({ baseId: 'appA', interfaceId: 'itfA', pageId: 'pagA', item: null, isDraft: false });
    // So nothing in the app offers to change the view or the base.
    expect([view.locked, base.permissions]).toEqual([true, []]);
  });
  it('names records by the first shown field if the page leaves out the one that does', () => {
    expect(make(source([['fldState'], ['fldName', false]])).table.primaryFieldId).toBe('fldState');
    expect(make(source([['fldState'], ['fldName']])).table.primaryFieldId).toBe('fldName');
  });
  it('is nothing if this person gets nothing of the part', () => {
    expect(tableOnPage({ page: whole, isDraft: false, item: 3, name: '', source: source([['fldName']]), looks: PLAIN })).toBeNull();
  });
  it('shows buttons of the page like fields, but never asks for them', () => {
    const made = make(source([['fldName']]), { buttons: [{ id: 'b1', label: 'Send', automationId: 'wflA' as never }] });
    const button = made.table.fields[1];
    expect([button?.type, button?.name, pageButtonIn(button?.id ?? '')]).toEqual(['button', 'Send', 'b1']);
    expect(asked(made).fields).toEqual(['fldName']);
  });
});
describe('what is asked for', () => {
  it('leaves filter and order to the server, which has more of them than this person can see', () => {
    const ask = asked(make(source([['fldName'], ['fldState']], { filter: all(is('fldState', 'selA')), sort: [{ fieldId: 'fldState', direction: 'asc' }] })));
    expect(Object.keys(ask).toSorted()).toEqual(['fields', 'group', 'summaries']);
  });
  it('sends what the reader adds', () => {
    const own = all(is('fldName', 'x'));
    expect(asked(make(source([['fldName']]), { own })).filter).toEqual(all({ field: 'fldName', operator: 'is', value: 'x' }));
  });
  it('sends no condition on a field that is not shown, not even one of a draft', () => {
    const ask = asked(make(source([['fldName'], ['fldSum', false]], { filter: all(is('fldSum', '1')) }), { own: all(is('fldName', 'x')) }));
    expect(JSON.stringify(ask)).not.toContain('fldSum');
    expect(ask.filter).toEqual(all({ field: 'fldName', operator: 'is', value: 'x' }));
  });
  it('sends groups and colours, because the server knows them only for views', () => {
    const looks = { layout: { as: 'grid', group: [{ fieldId: 'fldState', direction: 'desc' }], rowHeight: 'tall' }, color: { by: 'conditions', rules: [{ filter: all(is('fldName', 'x')), color: 'red' }] } } as unknown as Looks;
    const ask = asked(make(source([['fldName'], ['fldState']]), { looks }));
    expect([ask.group, ask.colors]).toEqual([[{ field: 'fldState', direction: 'desc' }], [all({ field: 'fldName', operator: 'is', value: 'x' })]]);
  });
  it('orders a calendar by its dates only if the page has no order', () => {
    const looks = { layout: { as: 'calendar', startFieldId: 'fldName', endFieldId: null }, color: null } as unknown as Looks;
    expect(asked(make(source([['fldName']]), { looks })).sort).toEqual([{ field: 'fldName', direction: 'asc' }]);
    expect('sort' in asked(make(source([['fldName'], ['fldState']], { sort: [{ fieldId: 'fldState', direction: 'asc' }] }), { looks }))).toBe(false);
  });
  it('is another revision when only the order of the page is another one', () => {
    const [one, other] = [make(source([['fldName']])), make(source([['fldName']], { sort: [{ fieldId: 'fldName', direction: 'asc' }] }))];
    expect(one.view.revision).not.toBe(other.view.revision);
  });
});
