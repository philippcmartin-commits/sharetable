import { expect, it } from 'vitest';
import { OlderPages } from '../../src/admin/olderPages.ts';

type Page = { entries: number[]; next: number | null };
function setUp() {
  const asked: { before: number; answer: (page: Page) => void; fail: () => void }[] = [];
  const pages = new OlderPages<number, number>((before) => new Promise((resolve, reject) => { asked.push({ before, answer: resolve, fail: () => { reject(new Error('offline')); } }); }));
  return { asked, pages };
}
const first = (): Page => ({ entries: [9, 8], next: 8 });

it('asks once, however often somebody clicks, and goes on where the last page ended', async () => {
  const { asked, pages } = setUp();
  const page = first();
  const wait = [pages.more(page), pages.more(page)];
  expect([asked.length, pages.below(page).isBusy]).toEqual([1, true]);
  asked[0]?.answer({ entries: [7, 6], next: 6 });
  await Promise.all(wait);
  expect(pages.below(page)).toEqual({ entries: [7, 6], next: 6, isBusy: false });
  const last = pages.more(page);
  expect(asked[1]?.before).toBe(6);
  asked[1]?.answer({ entries: [], next: null });
  await last;
  expect(pages.below(page)).toEqual({ entries: [7, 6], next: null, isBusy: false });
});
it('is at the end when the older page has nothing in it', async () => {
  const { asked, pages } = setUp();
  const page = first();
  const wait = pages.more(page);
  asked[0]?.answer({ entries: [], next: null });
  await wait;
  expect(pages.below(page).next).toBeNull();
});
it('drops an answer for an earlier filter', async () => {
  const { asked, pages } = setUp();
  const [old, now] = [first(), { entries: [5], next: 5 }];
  const late = pages.more(old);
  expect(pages.below(now)).toEqual({ entries: [], next: 5, isBusy: false });
  const wait = pages.more(now);
  asked[0]?.answer({ entries: [7], next: 7 });
  await late;
  expect(pages.below(now)).toEqual({ entries: [], next: 5, isBusy: true });
  asked[1]?.answer({ entries: [4], next: null });
  await wait;
  expect(pages.below(now).entries).toEqual([4]);
});
it('can be asked again after it failed', async () => {
  const { asked, pages } = setUp();
  const page = first();
  const wait = pages.more(page);
  asked[0]?.fail();
  await expect(wait).rejects.toThrow('offline');
  expect(pages.below(page)).toEqual({ entries: [], next: 8, isBusy: false });
});
