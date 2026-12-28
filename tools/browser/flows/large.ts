import assert from 'node:assert/strict';
import { cell, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

/** Moves the grid in every frame and measures how long each one took. */
const scroll = (down: number, right: number, frames: number): string => `(async () => {
  const grid = document.querySelector('[role=grid]'); const times = []; let last = performance.now();
  for (let at = 0; at < ${frames}; at += 1) {
    grid.scrollTop += ${down}; grid.scrollLeft += ${right};
    await new Promise(requestAnimationFrame);
    const now = performance.now(); times.push(now - last); last = now;
  }
  times.sort((a, b) => a - b);
  return { median: times[${frames >> 1}], slow: times.filter((time) => time > 50).length };
})()`;
export const large: Flow = {
  name: '50,000 records scroll without a frame over 50 ms', records: 50_000, alone: true,
  async run(stage) {
    const page = await stage.signIn('ada', stage.projects);
    page.setDefaultTimeout(30_000);
    await cell(page, 0, 0).waitFor();
    await page.waitForTimeout(800);
    for (const [name, down, right, frames] of [['slowly', 40, 0, 240], ['fast', 700, 0, 240], ['in jumps', 20_000, 0, 60], ['sideways', 0, 25, 100]] as const) {
      const tries: { median: number; slow: number }[] = [];
      // Something else on this computer can make a try slow. A slow grid is slow each time.
      while (tries.length < 3 && !tries.some(({ median, slow }) => median < 34 && slow === 0)) {
        await page.evaluate("document.querySelector('[role=grid]').scrollTo(0, 0)");
        await page.waitForTimeout(500);
        tries.push(await page.evaluate(scroll(down, right, frames)) as { median: number; slow: number });
      }
      const best = tries.toSorted((a, b) => a.slow - b.slow)[0];
      assert(best && best.median < 34 && best.slow === 0, `Scrolling ${name}: half of the frames take ${best?.median.toFixed(1)} ms, ${best?.slow} took over 50 ms`);
    }
    // The last columns have to be drawn as well.
    await page.getByRole('columnheader', { name: 'Changed' }).waitFor();
    await page.evaluate("{ const grid = document.querySelector('[role=grid]'); grid.scrollLeft = 0; grid.scrollTop = 1e9; }");
    await until(() => page.getByRole('grid').innerText(), (text) => /\b50,?000\b/.test(text), 'The last record is not there');
  },
};
