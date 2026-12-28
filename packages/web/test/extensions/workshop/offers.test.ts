import { expect, it } from 'vitest';
import { kitOffers, offersFor } from '../../../src/extensions/workshop/editor/offers.ts';
import { needs, TASKS } from '../needs.ts';

const kit = kitOffers();
const asked = needs([TASKS], [{ key: 'days', label: 'Days', type: 'number', default: 3 }]).needs;
const labels = (line: string): string[] | undefined => offersFor(line, asked, kit)?.offers.map(({ label }) => label);

it('everything that can be imported is offered, with what the types say about it', () => {
  expect(kit.map(({ label }) => label)).toEqual(expect.arrayContaining(['useRecords', 'useUpdate', 'may', 'CellValue', 'RecordItem', 'Button']));
  expect(kit.find(({ label }) => label === 'useRecords')).toMatchObject({ kind: 'function', info: expect.stringMatching(/^The records of a table/) as string });
});
it('behind "fields." stand the fields of extension.json, and in quotes all of its keys', () => {
  expect(labels('  {job.fields.ti')).toEqual(['title', 'hours', 'secret']);
  expect(labels('useRecords(\'ta')).toEqual(['tasks', 'title', 'hours', 'secret', 'days']);
  expect(labels('useField("tasks", "')).toEqual(['tasks', 'title', 'hours', 'secret', 'days']);
  expect(offersFor('useRecords(\'ta', asked, kit)?.typed).toBe(2);
});
it('nothing of ours is offered behind a finished text, behind a point, or as long as extension.json can not be read', () => {
  expect(labels('const a = \'x\'; const b')).toContain('useRecords');
  expect(labels('records.')).toBeUndefined();
  expect(offersFor('useRecords(\'', null, kit)).toBeNull();
});
