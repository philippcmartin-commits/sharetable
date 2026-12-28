import { beforeAll, describe, expect, it } from 'vitest';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

describe('a copy that only takes', () => {
  let h: House;
  let copy: Copy;
  beforeAll(async () => {
    h = await house();
    const { work } = h;
    await work.add(work.tasks, { [work.name]: 'Poster', [work.hours]: 2 });
    await work.add(work.tasks, { [work.name]: 'Flyer', [work.hours]: 5 });
    copy = await h.sync([work.name, work.hours]);
  });
  const names = () => h.column(h.clients, copy.tableId, copy.of(h.work.name));

  it('begins with every record and the chosen fields', async () => {
    expect(await names()).toEqual(['Poster', 'Flyer']);
    expect(await h.column(h.clients, copy.tableId, copy.of(h.work.hours))).toEqual([2, 5]);
    expect((await h.view(copy.id)).progress).toBeNull();
  });
  it('gets what changes, comes and goes', async () => {
    const { work } = h;
    const id = await work.add(work.tasks, { [work.name]: 'Logo' });
    await h.settled();
    expect(await names()).toEqual(['Poster', 'Flyer', 'Logo']);
    await work.change(id, { [work.name]: 'Logo 2' });
    await h.settled();
    expect(await names()).toEqual(['Poster', 'Flyer', 'Logo 2']);
    await h.trash(work.base, work.tasks, [id]);
    await h.settled();
    expect(await names()).toEqual(['Poster', 'Flyer']);
  });
});
