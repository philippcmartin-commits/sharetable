import { openPdf } from '../../../files/openPdf.ts';
import { canvasFor } from './draw.ts';

/** The first page. null: it can't be read, or needs a password. */
export default async function drawPdf(content: ArrayBuffer, signal: AbortSignal): Promise<HTMLCanvasElement | null> {
  const task = openPdf({ data: new Uint8Array(content) });
  const stop = (): void => { void task.destroy(); };
  // Without an answer it would wait for one for ever.
  task.onPassword = stop;
  signal.addEventListener('abort', stop);
  try {
    const page = await (await task.promise).getPage(1);
    const { width, height } = page.getViewport({ scale: 1 });
    const { canvas, scale } = canvasFor(width, height, true);
    await page.render({ canvas, viewport: page.getViewport({ scale }) }).promise;
    return canvas;
  } catch { return null; } finally { signal.removeEventListener('abort', stop); stop(); }
}
