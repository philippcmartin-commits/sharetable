/** A small picture of a file, drawn anew by the app. The frame gets this and never the file: no address, no original, nothing that stands in it beside the picture. */
export interface FramePicture { bytes: ArrayBuffer; type: PictureType; width: number; height: number }
/** What browsers make of a canvas. Never SVG: that is text, which a browser reads and follows. */
type PictureType = (typeof PICTURE_TYPES)[number];
const PICTURE_TYPES = ['image/webp', 'image/png', 'image/jpeg'] as const;
/** Pixels of its longer side, and bytes. */
export const PICTURE_LIMITS = { side: 640, bytes: 2_000_000 } as const;
const isSide = (value: unknown): boolean => Number.isSafeInteger(value) && (value as number) >= 1 && (value as number) <= PICTURE_LIMITS.side;

/** The last look before something of a file goes into a frame: only these four parts, and nothing that is too large or of another kind. */
export function framePicture({ bytes, type, width, height }: { bytes: ArrayBuffer; type: string; width: number; height: number }): FramePicture | null {
  const known = PICTURE_TYPES.find((one) => one === type);
  return known && bytes instanceof ArrayBuffer && bytes.byteLength > 0 && bytes.byteLength <= PICTURE_LIMITS.bytes && isSide(width) && isSide(height) ? { bytes, type: known, width, height } : null;
}
