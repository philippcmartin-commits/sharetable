import type { FrameLocator, Locator, Page } from 'playwright-core';

/** The extension on this page. */
export const inside = (page: Page): FrameLocator => page.frameLocator('iframe');
/** The window of the app for one file. */
export const viewer = (page: Page, name: string): Locator => page.getByRole('dialog', { name });
/** Whether somebody would have to scroll an extension sideways. */
export const isWide = (page: Page): Promise<boolean> => inside(page).locator('html').evaluate((element) => { const { scrollWidth = 0, clientWidth = 0 } = element as unknown as Record<string, number>; return scrollWidth > clientWidth; });
/** What the picture in a tile really shows: its size, where it comes from, and the colour in its middle. */
export async function drawn(tile: Locator): Promise<{ from: string; width: number; height: number; color: number[] }> {
  // One that is far away isn't asked for yet.
  await tile.scrollIntoViewIfNeeded();
  const image = tile.locator('img');
  await image.waitFor();
  return image.evaluate(async (element) => {
    interface Picture { src: string; naturalWidth: number; naturalHeight: number; decode: () => Promise<void> }
    interface Pen { drawImage: (...given: unknown[]) => void; getImageData: (...given: number[]) => { data: Iterable<number> } }
    const picture = element as unknown as Picture;
    await picture.decode();
    const canvas = new (globalThis as unknown as { OffscreenCanvas: new (width: number, height: number) => { getContext: (kind: string) => Pen } }).OffscreenCanvas(1, 1);
    const pen = canvas.getContext('2d');
    pen.drawImage(picture, picture.naturalWidth / 2, picture.naturalHeight / 2, 1, 1, 0, 0, 1, 1);
    return { from: picture.src.split(':')[0] ?? '', width: picture.naturalWidth, height: picture.naturalHeight, color: [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3) };
  });
}
/** Losing a little is what makes a preview small. */
export const isColor = (found: number[], wanted: number[]): boolean => found.every((value, at) => Math.abs(value - (wanted[at] ?? 0)) < 12);
