import { expect, it } from 'vitest';
import { cellMenu, groupMenu } from '../../src/grid/cellMenu.ts';
import type { CellActions } from '../../src/grid/cellMenu.ts';

const nothing = () => {};
const actions: CellActions = { onEdit: nothing, link: 'https://example.com', onOpen: nothing, onCopyLink: null, onComments: nothing, comments: 0, isChecked: false, onCheck: nothing, allChecked: false, onCheckAll: nothing, onAdd: nothing, onDuplicate: nothing, onDelete: nothing, count: 1, onColumnMenu: nothing };
const labels = (more: Partial<CellActions> = {}) => cellMenu({ ...actions, ...more }).map(({ label }) => label);

it('offers everything that the pointer can do in a row', () => {
  expect(labels()).toEqual(['Open record', 'Comments', 'Edit cell', 'Open link', 'Choose record', 'Choose all records', 'New record', 'Duplicate record', 'More about this column', 'Delete record']);
  expect(labels({ isChecked: true, allChecked: true, count: 1200 }).slice(4)).toEqual(['Take the tick away', 'Take all ticks away', 'New record', `Duplicate ${(1200).toLocaleString()} records`, 'More about this column', `Delete ${(1200).toLocaleString()} records`]);
});
it('says how many comments there are', () => { expect([labels({ comments: 1 })[1], labels({ comments: 3 })[1]]).toEqual(['1 comment', '3 comments']); });
it('leaves out what this person may not do', () => {
  expect(labels({ onComments: null, comments: 3, onEdit: null, link: null, onAdd: null, onDuplicate: null, onDelete: null, onColumnMenu: null })).toEqual(['Open record', 'Choose record', 'Choose all records']);
});
it('shows what a sync keeps from everybody, with the reason, but only if it can\'t be done', () => {
  const why = { edit: 'Because', add: 'Because', remove: 'Because' };
  const closed = cellMenu({ ...actions, onEdit: null, onAdd: null, onDelete: null, why }).filter((item) => item.why);
  expect(closed.map(({ label }) => label)).toEqual(['Edit cell', 'New record', 'Delete record']);
  expect(cellMenu({ ...actions, why }).some((item) => item.why)).toBe(false);
});
it('opens and closes a group', () => {
  expect(groupMenu({ isClosed: true, onToggle: nothing, onAdd: null }).map(({ label }) => label)).toEqual(['Open group']);
  expect(groupMenu({ isClosed: false, onToggle: nothing, onAdd: nothing }).map(({ label }) => label)).toEqual(['Close group', 'New record in this group']);
});
