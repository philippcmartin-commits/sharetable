import type { Id } from './ids.ts';
import type { Look } from './looks.ts';

export const LOOK_PICTURE_LIMITS = { bytes: 2 * 1024 * 1024, /** Of the longer side. */ pixels: 4096 } as const;
export const LOOK_PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;

/** For whoever only looks: addresses instead of IDs. */
export type ShownLook = Omit<Look, 'logo' | 'banner'> & { logo?: string; banner?: string };
export function shownLook(look: Look, addressOf: (id: Id<'picture'>) => string): ShownLook {
  const { logo, banner, ...rest } = look;
  return { ...rest, ...(logo ? { logo: addressOf(logo) } : {}), ...(banner ? { banner: addressOf(banner) } : {}) };
}
export const picturesInLook = (look: Pick<Look, 'logo' | 'banner'> | null | undefined): Id<'picture'>[] => [look?.logo, look?.banner].filter((id) => id !== undefined);
/** For people who are signed in. */
export const pictureAddress = (baseId: Id<'base'>, id: Id<'picture'>): string => `/api/v1/bases/${baseId}/pictures/${id}`;
