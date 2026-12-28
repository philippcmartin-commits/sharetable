import { beforeEach, expect, it } from 'vitest';
import type { Id, LiveDoor } from '@sharetable/shared';
import type { ContentSite } from '../handlers/contentSite.ts';
import { Screen } from '../live/screen.ts';
import { filesWith, TASKS, workshop } from './workshop.ts';
import type { Workshop } from './workshop.ts';

let w: Workshop;
let extension: Id<'extension'>;
beforeEach(async () => {
  w = await workshop();
  extension = await w.extension();
});
async function screen(who: string, door?: LiveDoor) {
  const { parts, url } = w.running;
  const port = Number(new URL(url).port);
  const open = await Screen.open({ live: parts.live, port } as ContentSite, { headers: { cookie: w.cookieOf(who), origin: `http://127.0.0.1:${port}` } });
  await open.watchAll([{ tableId: w.tasks, records: [], ...(door ? { door } : {}) }], w.base as Id<'base'>);
  await open.news();
  return { kinds: async (): Promise<string[]> => (await open.news()).map(({ type }) => type) };
}
const next = () => w.release(extension, filesWith({ tables: [TASKS] }, 'const second = 2;'));

it('people of a base hear of a new, a changed and a removed place, and of a version that one takes by itself', async () => {
  await w.person('vera', 'viewer');
  const vera = await screen('vera');
  const fixed = await w.place(w.use(extension));
  expect(await vera.kinds()).toEqual(['structure']);
  await next();
  expect(await vera.kinds(), 'a version that nobody uses there').toEqual([]);
  await w.must('ada', 'PATCH', `${w.places}/${fixed}`, { use: w.use(extension, undefined, { version: 'newest' }) });
  expect(await vera.kinds()).toEqual(['structure']);
  await next();
  expect(await vera.kinds()).toEqual(['structure']);
  await w.must('ada', 'DELETE', w.extensionAt(extension));
  expect(await vera.kinds()).toEqual(['structure']);
  await w.must('ada', 'DELETE', `${w.places}/${fixed}`);
  expect(await vera.kinds()).toEqual(['structure']);
});
it('a reader of a page hears of a version that the page takes by itself, and only then', async () => {
  const fixed = await w.page(w.extensionPage(extension));
  const newest = await w.page(w.extensionPage(extension, undefined, { version: 'newest' }));
  const [one, two] = [await screen('guest', { page: fixed, item: 0 }), await screen('guest', { page: newest, item: 0 })];
  await next();
  expect(await one.kinds()).toEqual([]);
  expect((await two.kinds()).length).toBeGreaterThan(0);
});
