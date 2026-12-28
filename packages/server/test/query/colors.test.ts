import { describe, expect, it } from 'vitest';
import { listRecordsSchema, newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import type { Gate } from '../../src/data/gate.ts';
import { listRecords } from '../../src/data/query/list.ts';
import { options, p, t, tables, users } from '../records/fixture.ts';
import { notSecret, person, world } from './fixture.ts';
import type { World } from './fixture.ts';

const { projects, tasks } = tables;
const by = (userId: Id<'user'>, rights: Parameters<typeof person>[0] = {}): Gate => person({ actor: { kind: 'user', userId, sessionId: newId('session') }, ...rights });
const ada = by(users.ada);
const list = (w: World, who: Gate, input: object) => listRecords(w.reads, who, projects, listRecordsSchema.parse(input));
const colors = async (w: World, who: Gate, input: object) => (await list(w, who, input)).colors;
const rule = (field: string, operator: string, value?: unknown) => ({ match: 'all', items: [{ field, operator, ...(value === undefined ? {} : { value }) }] });
const saved = (fieldId: string, operator: string, value: unknown) => ({ filter: { match: 'all', items: [{ fieldId, operator, value }] }, color: 'red' });
const filled = (w: World) => w.create(projects, { [p.name]: 'one', [p.budget]: 1, [p.status]: options.done }, { [p.name]: 'two', [p.budget]: 5 }, { [p.name]: 'three', [p.budget]: 9 });

describe('colours by conditions', () => {
  it('are told as the first rule that a record matches', async () => {
    const w = world();
    filled(w);
    const rules = [rule('budget', 'gt', 7), { match: 'all', items: [] }, rule('budget', 'gt', 4), rule('status', 'is', options.done)];
    expect(await colors(w, ada, { colors: rules })).toEqual([3, 2, 0]);
    expect(await colors(w, ada, {})).toEqual([]);
  });
  it('come for every stretch of the list, and are empty for a place without a record', async () => {
    const w = world();
    const ids = filled(w);
    const asked = { colors: [rule('budget', 'gt', 4)], size: 1 };
    const { head } = await list(w, ada, asked);
    w.update(projects, ids[1]!, { [p.name]: 'secret' });
    const ben = by(users.ben, { rows: notSecret });
    expect(await colors(w, ada, { ...asked, list: head?.list, start: 1, size: 5 })).toEqual([0, 0]);
    expect(await colors(w, ben, { colors: asked.colors })).toEqual([null, 0]);
  });
  it('come from the view unless the request has others', async () => {
    const w = world();
    filled(w);
    const viewId = w.view(projects, { color: { by: 'conditions', rules: [saved(p.budget, 'gt', 4)] } } as never);
    expect(await colors(w, ada, { viewId })).toEqual([null, 0, 0]);
    expect(await colors(w, ada, { viewId, colors: [rule('budget', 'lt', 4)] })).toEqual([0, null, null]);
    expect(await colors(w, ada, { viewId, colors: [] })).toEqual([]);
  });
  it('tell nothing about a field or a linked record that the person can not see', async () => {
    const w = world();
    filled(w);
    const ben = by(users.ben, { fields: { [p.budget]: 'hidden' } });
    await expect(list(w, ben, { colors: [rule('budget', 'gt', 4)] })).rejects.toMatchObject({ code: 'notFound', path: expect.arrayContaining(['colors', 0]) });
    const color = { by: 'conditions', rules: [saved(p.budget, 'gt', 4)] };
    await expect(list(w, ben, { viewId: w.view(projects, { color } as never) })).rejects.toMatchObject({ code: 'notAllowed' });
    const [open = '', secret = ''] = w.create(tasks, { [t.title]: 'Dig' }, { [t.title]: 'secret' });
    w.create(projects, { [p.name]: 'four', [p.tasks]: [open] }, { [p.name]: 'five', [p.tasks]: [secret] });
    expect(await colors(w, by(users.ben, { rows: notSecret }), { colors: [rule('tasks', 'isNotEmpty')] })).toEqual([null, null, null, 0, null]);
    expect(await colors(w, ada, { colors: [rule('tasks', 'isNotEmpty')] })).toEqual([null, null, null, 0, 0]);
  });
  it('have a limit for the conditions of all rules together', () => {
    const many = (count: number) => ({ match: 'all', items: Array.from({ length: count }, () => rule('name', 'isEmpty').items[0]) });
    expect(listRecordsSchema.safeParse({ colors: [many(100), many(100)] }).success).toBe(true);
    expect(listRecordsSchema.safeParse({ colors: [many(100), many(100), many(1)] }).success).toBe(false);
  });
});
