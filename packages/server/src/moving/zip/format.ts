import type { Said } from '@sharetable/shared';
import { BrokenParcel } from '../../data/moving/parcel/source.ts';

/** A ZIP file that is damaged, or made to do harm. The message is for whoever sent it. */
export class BrokenZip extends BrokenParcel {
  constructor(said: Said) { super(said); this.name = 'BrokenZip'; }
}

/** The first four bytes of each part, as a number. */
export const [LOCAL, CENTRAL, END, FAR_END] = [0x04034b50, 0x02014b50, 0x06054b50, 0x07064b50];
/** Lengths without names, comments and additions. */
export const [LOCAL_BYTES, CENTRAL_BYTES, END_BYTES, FAR_END_BYTES] = [30, 46, 22, 20];
export const [STORED, DEFLATED] = [0, 8];
/** Bits in the flags of an entry. */
export const FLAGS = { encrypted: 0x1, sizesAfter: 0x8, patched: 0x20, stronglyEncrypted: 0x40, utf8: 0x800, hiddenHeaders: 0x2000 } as const;

/** Without the extension for larger files (ZIP64) a size has 32 bits and the number of entries 16. The highest value of each says "look in the extension". */
export const MOST_BYTES = 0xffff_fffe;
export const MOST_ENTRIES = 0xfffe;
/** A text that is packed better than this is not from us, and hardly from anybody else. Small ones can't do harm. */
export const MOST_PACKED = 250;
export const PACKED_FREELY = 10_000_000;
