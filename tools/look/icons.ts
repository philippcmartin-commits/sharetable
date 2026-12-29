import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { root } from '../files.ts';

/** Draws the icons for home screens and for the programs on Windows from `mark.svg` and `mark-small.svg`. Only needed when one of them changes: `node tools/look/icons.ts`. */
const [mark, small] = ['mark', 'mark-small'].map((name) => readFileSync(join(root, `packages/web/src/look/${name}.svg`), 'utf8')) as [string, string];
const ICONS = [
  { file: 'icon-192.png', size: 192, whole: false }, { file: 'icon-512.png', size: 512, whole: false },
  // Systems cut these into their own shape, so the colour goes to the edge.
  { file: 'icon-maskable-512.png', size: 512, whole: true }, { file: 'apple-touch-icon.png', size: 180, whole: true },
];
/** In one file, because Windows shows it small and large. */
const WINDOWS = [16, 20, 24, 32, 48, 64, 256];

/** The form of an `.ico`: a list that says where each picture lies, then the pictures. */
function windowsIcon(pictures: { size: number; png: Buffer }[]): Buffer {
  const list = Buffer.alloc(6 + pictures.length * 16);
  list.writeUInt16LE(1, 2);
  list.writeUInt16LE(pictures.length, 4);
  let at = list.length;
  for (const [index, { size, png }] of pictures.entries()) {
    const entry = 6 + index * 16;
    // 256 doesn't fit into a byte and is written as 0.
    list.writeUInt8(size % 256, entry);
    list.writeUInt8(size % 256, entry + 1);
    list.writeUInt16LE(1, entry + 4);
    list.writeUInt16LE(32, entry + 6);
    list.writeUInt32LE(png.length, entry + 8);
    list.writeUInt32LE(at, entry + 12);
    at += png.length;
  }
  return Buffer.concat([list, ...pictures.map(({ png }) => png)]);
}

const browser = await chromium.launch({ channel: 'chrome' });
const draw = async (svg: string, size: number, omitBackground: boolean): Promise<Buffer> => {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  const png = await page.screenshot({ omitBackground });
  await page.close();
  return png;
};
try {
  for (const { file, size, whole } of ICONS) {
    const drawn = whole ? mark.replace(/<rect[^>]*fill="([^"]+)"[^>]*>/, '<rect x="-8" y="-8" width="48" height="48" fill="$1"/>').replace('viewBox="0 0 32 32"', 'viewBox="-2 -2 36 36"') : mark;
    writeFileSync(join(root, 'packages/web/public', file), await draw(drawn, size, !whole));
  }
  const pictures: { size: number; png: Buffer }[] = [];
  for (const size of WINDOWS) pictures.push({ size, png: await draw(size < 32 ? small : mark, size, true) });
  writeFileSync(join(root, 'packages/setup/windows/Toastable.ico'), windowsIcon(pictures));
} finally { await browser.close(); }
