import { LOOK_PICTURE_LIMITS, LOOK_PICTURE_TYPES, t } from '@toastable/shared';

/** Pixels of the longer side: enough for a sharp screen at the size in which each is shown. */
const SIDES = { logo: 512, banner: 2000 } as const;
/** A picture of a few kilobytes can have billions of pixels, and a browser needs four bytes for each. */
const MOST_PIXELS = 60_000_000;
const written = (canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> => new Promise((resolve) => { canvas.toBlob(resolve, type, quality); });

/** The picture drawn anew, not larger than it is shown. Throws an error that can be told. */
export async function shrink(file: File, what: keyof typeof SIDES): Promise<File> {
  if (!(LOOK_PICTURE_TYPES as readonly string[]).includes(file.type)) throw new Error(t('A picture has to be a PNG, JPEG, WebP or GIF file'));
  const address = URL.createObjectURL(file);
  try {
    const picture = new Image();
    const isLoaded = await new Promise<boolean>((resolve) => { picture.onload = () => { resolve(true); }; picture.onerror = () => { resolve(false); }; picture.src = address; });
    const { naturalWidth: width, naturalHeight: height } = picture;
    if (!isLoaded || width === 0 || height === 0) throw new Error(t('This picture is damaged'));
    if (width * height > MOST_PIXELS) throw new Error(t('This picture has too many pixels. Make it smaller first'));
    const scale = Math.min(1, SIDES[what] / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const pen = canvas.getContext('2d');
    if (!pen) throw new Error(t('This browser can\'t draw the picture'));
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    // A browser that can't write WebP makes a PNG of it. That gets too large for photos, so those become a JPEG.
    for (const [type, quality] of [['image/webp', 0.88], ['image/webp', 0.6], ['image/jpeg', 0.85]] as const) {
      const drawn = await written(canvas, type, quality);
      if (drawn && drawn.size <= LOOK_PICTURE_LIMITS.bytes) return new File([drawn], what, { type: drawn.type });
    }
    throw new Error(t('This picture is too large'));
  } finally { URL.revokeObjectURL(address); }
}
