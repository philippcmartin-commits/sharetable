import { beforeEach, describe, expect, it } from 'vitest';

import { dashboard, list, source, studio, when } from '../pages/studio.ts';
import type { Studio } from '../pages/studio.ts';
import { ask, house, when as whenIn } from '../forms/house.ts';

let s: Studio;
beforeEach(async () => { s = await studio(); }, 30_000);
const setUp = async () => {
  const stage = await s.field(s.tasks, 'Stage', 'text');
  await s.add(s.tasks, { [s.name]: 'Open one', [stage]: 'public' });
  await s.add(s.tasks, { [s.name]: 'SECRET one', [stage]: 'internal' });
  await s.person('cleo', null);
  await s.role('cleo', 'base', s.base, 'creator');
  return stage;
};
const seen = async (page: string, query = ''): Promise<string> => { const { status, body } = await s.send('guest', 'POST', `${s.records(s.tasks)}/query?page=${page}${query}`, {}); return `${status} ${JSON.stringify(body)}`; };
/** What a Creator can do with the field that keeps records out of a page. None of it may show the reader more. */
const ways: [string, (stage: string) => Promise<unknown>][] = [
  ['delete it', (stage) => s.send('cleo', 'DELETE', `${s.inBase}/tables/${s.tasks}/fields/${stage}`)],
  ...(['number', 'checkbox', 'date', 'longText', 'singleSelect', 'email', 'rating', 'duration'] as const).map((type): [string, (stage: string) => Promise<unknown>] => [`make it ${type}`, (stage) =>
    s.send('cleo', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${stage}`, { acceptLoss: true, field: { type, options: { number: { precision: 0 }, date: { format: 'iso' }, longText: { rich: false }, singleSelect: { options: [] }, rating: { max: 5 }, duration: { format: 'h:mm' } }[type as string] ?? {} } })]),
];
describe('a page that shows some records', () => {
  it.each(ways)('shows no others after a Creator did this with the field: %s', async (_, change) => {
    const stage = await setUp();
    const filters = [when(stage as never, 'is', 'public'), when(stage as never, 'isNot', 'internal'), when(stage as never, 'contains', 'pub')];
    const pages: [string, string][] = [];
    for (const filter of filters) pages.push([await s.page(list(source(s.tasks, [s.name, { fieldId: stage as never, shown: false }], { filter }))), '']);
    pages.push([await s.page(dashboard({ kind: 'list', source: source(s.tasks, [s.name, { fieldId: stage as never, shown: false }], { filter: filters[0] }), layout: { as: 'grid', group: [], rowHeight: 'short' } })), '&item=0']);
    for (const [page, item] of pages) { const before = await seen(page, item); expect(before).toContain('Open one'); expect(before).not.toContain('SECRET'); }
    const { status, body } = await change(stage) as { status: number; body: unknown };
    expect([_, status, status === 200 ? null : body]).toEqual([_, 200, null]);
    for (const [index, [page, item]] of pages.entries()) if (page) expect([index, await seen(page, item)]).not.toEqual([index, expect.stringContaining('SECRET')]);
  });
});

describe('a form by link that offers some records', () => {
  it.each(['delete', 'number', 'checkbox', 'longText'])('offers no others after: %s', async (way) => {
    const h = await house();
    await h.makeProject('Open project', 'public');
    await h.makeProject('SECRET project', 'internal');
    const id = await h.form('view', [ask(h.name), ask(h.project, { linkChoices: whenIn(h.stage, 'is', 'public') })]);
    const { secret } = await h.publish(id);
    expect((await h.search(secret, h.project, 'project')).text).toContain('Open project');
    const place = `${h.inBase}/tables/${h.projects}/fields/${h.stage}`;
    const reply = way === 'delete' ? await h.send('ada', 'DELETE', place) : await h.send('ada', 'PATCH', place, { acceptLoss: true, field: { type: way, options: { number: { precision: 0 }, longText: { rich: false } }[way] ?? {} } });
    expect([way, reply.status]).toEqual([way, 200]);
    expect((await h.search(secret, h.project, 'project')).text).not.toContain('SECRET');
    expect((await h.open(secret)).text).not.toContain('SECRET');
  });
});

