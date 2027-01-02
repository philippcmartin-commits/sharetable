import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';

/** What stands on a page of the setup without room between it and its neighbour: boxes need 12 pixels, a box and a text 8. Each of them is right alone; only beside each other it shows. */
const TOO_CLOSE = `(() => {
  const isBox = (one) => { const style = getComputedStyle(one); return parseFloat(style.borderTopWidth) > 0 || style.backgroundColor !== 'rgba(0, 0, 0, 0)'; };
  const all = [...document.querySelectorAll('main :is(h1, h2, h3, p, ul, ol, dl, pre, summary, textarea, input[type=text], button, .button, .choice, .card, .note)')]
    .filter((one) => !one.parentElement.closest('.choice') && !one.closest('.unseen') && one.checkVisibility()).map((one) => ({ one, at: one.getBoundingClientRect() }));
  const named = (one) => (one.textContent || one.value || one.tagName).trim().slice(0, 40);
  return all.flatMap((a) => all.filter((b) => {
    if (a === b || a.one.contains(b.one) || b.one.contains(a.one) || Math.min(a.at.right, b.at.right) - Math.max(a.at.left, b.at.left) < 8) return false;
    const room = b.at.top - a.at.bottom;
    return room > -1 && room < (isBox(a.one) && isBox(b.one) ? 11.5 : isBox(a.one) || isBox(b.one) ? 7.5 : 3.5);
  }).map((b) => named(a.one) + ' | ' + named(b.one)));
})()`;
export async function roomy(page: Page): Promise<void> { assert.deepEqual(await page.evaluate(TOO_CLOSE), [], 'These stand too close together'); }
