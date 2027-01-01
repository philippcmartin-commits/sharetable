import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { panel, until } from './stage.ts';

/* The fields of an open record while its page is being built, for the ways that move them. */
export const field = (page: Page, name: string): Locator => panel(page).locator('[data-field]').filter({ has: page.getByRole('heading', { name, exact: true }) });
export const handle = (page: Page, name: string): Locator => panel(page).getByRole('button', { name: `Move ${name}`, exact: true });
/** What stands beside each other on the screen, by where it is and not by what the page says about itself. */
async function rows(page: Page): Promise<string> {
  const all = await panel(page).locator('h3').evaluateAll((titles) => titles.map((title) => ({ name: (title as { innerText: string }).innerText, box: title.getBoundingClientRect() })).filter(({ box }) => box.width > 0).map(({ name, box: { x, y } }) => ({ name, x, y })));
  const lines = new Map<number, { name: string; x: number }[]>();
  for (const { name, x, y } of all) { const line = [...lines.keys()].find((one) => Math.abs(one - y) < 12) ?? y; lines.set(line, [...lines.get(line) ?? [], { name: name.trim(), x }]); }
  return [...lines].sort(([a], [b]) => a - b).map(([, line]) => line.sort((a, b) => a.x - b.x).map(({ name }) => name).join('+')).join(' ');
}
export const stand = (page: Page, expected: string): Promise<string> => until(() => rows(page), (now) => now === expected, `The fields stand as "${expected}"`);
interface To { name: string; /** Of its width and height. */ x: number; y: number }
/** Takes a field by its label or its handle and holds it over a place. */
export async function hold(page: Page, from: Locator, { name, x, y }: To): Promise<void> {
  const [start, end] = [await from.boundingBox(), await field(page, name).boundingBox()];
  assert(start && end, 'Both are on the screen');
  await page.mouse.move(start.x + Math.min(12, start.width / 2), start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + 16, start.y + start.height / 2 + 9);
  await page.mouse.move(end.x + end.width * x, end.y + end.height * y, { steps: 8 });
}
export async function drag(page: Page, from: Locator, to: To): Promise<void> { await hold(page, from, to); await page.mouse.up(); }
export const label = (page: Page, name: string): Locator => field(page, name).getByRole('heading', { name, exact: true });
