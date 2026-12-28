import { framePicture, PICTURE_LIMITS } from '@sharetable/shared';
import type { FramePicture, ReadAttachment } from '@sharetable/shared';
import { errorFrom } from '../../../api/ApiError.ts';
import { shownAs } from '../../../files/fileKinds.ts';

/** A larger file is fetched only when somebody opens it. */
const LARGEST = 25_000_000;
/** A picture of a few kilobytes can have billions of pixels, and a browser needs four bytes for each. */
const MOST_PIXELS = 60_000_000;

/** Whether it is worth asking for this one. */
export const hasPreview = ({ type, size }: Pick<ReadAttachment, 'type' | 'size'>): boolean => size <= LARGEST && shownAs({ type, size }) !== null;

/** A canvas with these sides, or a smaller one of the same shape. */
export function canvasFor(width: number, height: number, mayGrow: boolean): { canvas: HTMLCanvasElement; scale: number } {
  const fits = PICTURE_LIMITS.side / Math.max(width, height);
  const scale = mayGrow ? fits : Math.min(1, fits);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  return { canvas, scale };
}
/** `blob` has one of the types that `shownAs` knows, so the browser never takes it for SVG, whatever is in it. */
async function drawPicture(blob: Blob): Promise<HTMLCanvasElement | null> {
  const address = URL.createObjectURL(blob);
  try {
    const picture = new Image();
    // Loaded isn't unpacked yet: its size is known before it costs anything.
    const isLoaded = await new Promise<boolean>((resolve) => { picture.onload = () => { resolve(true); }; picture.onerror = () => { resolve(false); }; picture.src = address; });
    const { naturalWidth: width, naturalHeight: height } = picture;
    if (!isLoaded || width === 0 || height === 0 || width * height > MOST_PIXELS) return null;
    const { canvas } = canvasFor(width, height, false);
    const pen = canvas.getContext('2d');
    if (!pen) return null;
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally { URL.revokeObjectURL(address); }
}
const PAPER = { width: 453, height: 640, edge: 24, line: 16 } as const;
/** The first lines, as on a sheet of paper. */
function drawText(text: string): HTMLCanvasElement | null {
  const { canvas } = canvasFor(PAPER.width, PAPER.height, false);
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  pen.fillStyle = '#ffffff';
  pen.fillRect(0, 0, PAPER.width, PAPER.height);
  pen.fillStyle = '#18201b';
  pen.font = '11px monospace';
  const lines = text.slice(0, 10_000).split(/\r?\n/, Math.floor((PAPER.height - 2 * PAPER.edge) / PAPER.line));
  for (const [at, line] of lines.entries()) pen.fillText(line.replaceAll('\t', '  ').slice(0, 60), PAPER.edge, PAPER.edge + (at + 1) * PAPER.line);
  return canvas;
}

/** Fetches a file with the rights of this person and draws it small. null: it has no preview. */
export async function drawFile({ url, type, size }: ReadAttachment, signal: AbortSignal): Promise<FramePicture | null> {
  const as = shownAs({ type, size });
  const answer = await fetch(url, { credentials: 'same-origin', signal });
  if (!answer.ok) throw errorFrom(answer.status, await answer.json().catch(() => null));
  const canvas = as === 'picture' ? await drawPicture(new Blob([await answer.arrayBuffer()], { type }))
    : as === 'pdf' ? await (await import('./drawPdf.ts')).default(await answer.arrayBuffer(), signal)
    : as === 'text' ? drawText(await answer.text()) : null;
  if (!canvas) return null;
  // A browser that can't write WebP makes a PNG of it.
  const drawn = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/webp', 0.8); });
  return drawn && framePicture({ bytes: await drawn.arrayBuffer(), type: drawn.type, width: canvas.width, height: canvas.height });
}
