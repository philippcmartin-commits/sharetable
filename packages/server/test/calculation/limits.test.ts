import { newId } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { Base, count, formula, ids, link, lookup, rollup } from './base.ts';

const [hubs, notes] = [newId('table'), newId('table')];
const h = ids('name', 'notes', 'texts', 'again', 'tripled', 'joined', 'number', 'peers', 'peerTexts');
const n = ids('name', 'text');
const makeBase = () => new Base({
  [hubs]: {
    [h.name]: ['text'], [h.notes]: link(notes, null), [h.texts]: lookup(h.notes, n.text), [h.number]: count(h.notes),
    [h.tripled]: formula(`ARRAYFLATTEN({${h.texts}}, {${h.texts}}, {${h.texts}})`), [h.again]: formula(`{${h.tripled}} & {${h.tripled}}`),
    [h.joined]: rollup(h.notes, n.text, 'values'), [h.peers]: link(hubs, null), [h.peerTexts]: lookup(h.peers, h.tripled),
  },
  [notes]: { [n.name]: ['text'], [n.text]: ['longText', { rich: false }] },
});

it('a list that would grow over several fields ends with an error, and saving still works', () => {
  const base = makeBase();
  const linked = Array.from({ length: 1200 }, () => base.add(notes, { [n.text]: 'x' }));
  const [one, two, three] = [0, 1, 2].map(() => base.add(hubs, { [h.notes]: linked })) as [`rec${string}`, `rec${string}`, `rec${string}`];
  const all = base.add(hubs, { [h.peers]: [one, two, three] });
  expect(base.cell(hubs, one, h.tripled)).toHaveLength(3600);
  expect(base.cell(hubs, all, h.peerTexts)).toMatchObject({ error: 'ERROR', message: 'A list has at most 10000 entries' });
  base.set(hubs, all, { [h.peers]: [one, two] });
  expect(base.cell(hubs, all, h.peerTexts)).toHaveLength(2);
  expect(base.wrongCells()).toEqual([]);
});

it('a list of long texts ends with an error', () => {
  const base = makeBase();
  const linked = Array.from({ length: 11 }, () => base.add(notes, { [n.text]: 'x'.repeat(100_000) }));
  const id = base.add(hubs, { [h.notes]: linked.slice(1) });
  expect(base.cell(hubs, id, h.texts)).toHaveLength(10);
  expect(base.cell(hubs, id, h.again)).toMatchObject({ error: 'ERROR' });
  base.set(hubs, id, { [h.notes]: linked });
  const tooLong = { error: 'ERROR', message: expect.stringContaining('1000000 characters') };
  expect([h.texts, h.joined, h.number].map((field) => base.cell(hubs, id, field))).toEqual([expect.objectContaining(tooLong), expect.objectContaining(tooLong), 11]);
});
