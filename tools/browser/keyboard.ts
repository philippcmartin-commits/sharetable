import type { Page } from 'playwright-core';
import { until } from './stage.ts';

const focused = (page: Page): Promise<string> => page.evaluate("(document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').trim()");
/** With the Tab key alone. */
export async function reach(page: Page, name: RegExp): Promise<void> {
  const passed: string[] = [];
  for (let step = 0; step < 90; step += 1) {
    await page.keyboard.press('Tab');
    const now = await focused(page);
    if (name.test(now)) return;
    passed.push(now.slice(0, 40));
  }
  throw new Error(`The Tab key never comes to ${name}. It came to ${passed.join(', ')}`);
}
export const hasFocus = (page: Page, name: RegExp): Promise<string> => until(() => focused(page), (now) => name.test(now), `${name} has the focus`);
