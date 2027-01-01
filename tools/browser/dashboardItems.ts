import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { until } from './stage.ts';

/* What is on a dashboard while it is being built, for the ways that drag it. */
export interface Item { kind: string; title: string }
export interface Spot { x: number; y: number }
export interface Box extends Spot { width: number; height: number }
export const boxOf = async (what: Locator): Promise<Box> => { const box = await what.boundingBox(); assert(box, 'It can be seen'); return box; };
export const at = ({ x, y, width, height }: Box, across = 0.5, down = 0.5): Spot => ({ x: x + width * across, y: y + height * down });
export const palette = (page: Page): Locator => page.getByRole('group', { name: 'Add to the dashboard' });
export const items = (page: Page): Locator => page.getByRole('main').locator('section[data-kind]');
/** Presses and moves, and doesn't let go yet. */
export async function carry(page: Page, from: Spot, to: Spot): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
}
/** Nothing glides any more, so that places can be compared. */
export const rests = (page: Page): Promise<unknown> => until(() => page.evaluate('document.getAnimations().filter((one) => !one.effect.getKeyframes()[0].opacity).length'), (now) => now === 0, 'Everything has come to rest');
