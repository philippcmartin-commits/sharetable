import type { Id } from '@toastable/shared';
import { beforeAll, expect, it } from 'vitest';
import { list, source, when } from '../pages/studio.ts';
import { helpers } from './board.ts';
import type { Helpers } from './board.ts';

/* Which records a page lets through decides what strangers can change there. More of them is never a yes by itself (decision 034). */
let s: Helpers;
beforeAll(async () => { s = await helpers(); }, 60_000);
const publish = async (page: Id<'page'>, filter: unknown): Promise<unknown> => {
  await s.save(page, s.board({ filter } as Parameters<typeof s.board>[0]));
  const draft = await s.readDraft(page);
  expect((await s.publish(draft)).status).toBe(200);
  return draft.linkWarnings;
};
/** Changing and deleting a record that the page didn't show before. */
const reach = async (secret: string, pageId: Id<'page'>): Promise<number[]> =>
  [(await s.write(secret, s.other, { [s.name]: 'By a stranger' }, { pageId })).status, (await s.drop(secret, s.other, { pageId })).status];
const formula = (tableId: Id<'table'>, id: Id<'field'>, text: string) => s.must('ada', 'PATCH', `${s.inBase}/tables/${tableId}/fields/${id}`, { field: { type: 'formula', options: { formula: text } } });

it('leaves a page out whose filter went away, and lets one go on that got its first filter', async () => {
  const page = await s.page(s.board(), 'Wide');
  const { secret } = await s.linkFor({ mayChange: true, mayDelete: true }, [page]);
  expect(await reach(secret, page)).toEqual([404, 404]);
  await publish(page, null);
  expect(await reach(secret, page)).toEqual([404, 404]);
  expect((await s.look(secret, page)).status).toBe(404);
  const open = await s.linkFor({ mayChange: true }, [page]);
  await publish(page, when(s.isOpen, 'is', true));
  expect((await s.write(open.secret, s.roof, { [s.name]: 'Roof' }, { pageId: page })).status).toBe(200);
  // Links that only show go on as they did: whoever may share has published it.
  const shows = await s.linkFor({ mayChange: false, mayDelete: false }, [page]);
  await publish(page, null);
  expect((await s.look(shows.secret, page)).status).toBe(200);
});
it('leaves it out when a formula behind the filter says something else', async () => {
  const mark = await s.field(s.tasks, 'Mark', 'formula', { formula: `IF({${s.isOpen}}, "yes", "no")` });
  const page = await s.page(list(source(s.tasks, [s.written(s.name), { fieldId: mark, shown: false }], { filter: when(mark, 'is', 'yes'), allowDelete: true })), 'Marked');
  const { secret } = await s.linkFor(undefined, [page]);
  expect((await s.write(secret, s.roof, { [s.name]: 'Roof' }, { pageId: page })).status).toBe(200);
  await formula(s.tasks, mark, '"yes"');
  expect(await reach(secret, page)).toEqual([404, 404]);
});
it('leaves it out when a rule for everyone goes away', async () => {
  await s.confirm();
  await s.must('ada', 'PUT', `${s.inBase}/record-rules`, { principal: { type: 'everyone' }, tableId: s.tasks, records: when(s.name, 'isNot', String((await s.cells(s.other))[s.name])) });
  const page = await s.page(s.board({ filter: null }), 'Ruled');
  const { secret } = await s.linkFor(undefined, [page]);
  expect((await s.look(secret, page)).status).toBe(200);
  await s.dropRules();
  expect(await reach(secret, page)).toEqual([404, 404]);
});
it('leaves it out when a link field would offer other names', async () => {
  const word = await s.field(s.clients, 'Word', 'formula', { formula: `IF({${s.client}} = "Harbour", "yes", "no")` });
  const page = await s.page(list(source(s.tasks, [s.written(s.name), s.isOpen, s.written(s.site, { linkChoices: when(word, 'is', 'yes') })], { filter: when(s.isOpen, 'is', true) })), 'Offered');
  const { secret } = await s.linkFor({ mayChange: true }, [page]);
  const at = { pageId: page };
  expect((await s.choices(secret, 'harb', at)).body.choices).toHaveLength(1);
  await formula(s.clients, word, '"yes"');
  expect((await s.choices(secret, 'tower', at)).status).toBe(404);
});
