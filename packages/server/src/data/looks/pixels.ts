/** How large a picture says it is. A small file can unfold into billions of points, and then every browser that shows it stands still. */
interface Pixels { width: number; height: number }

/** null: it can't be read, so it isn't the picture that its first bytes promise. */
export function pixelsOf(bytes: Buffer, mediaType: string): Pixels | null {
  try {
    const found = READERS[mediaType]?.(bytes) ?? null;
    return found && found.width > 0 && found.height > 0 ? found : null;
  } catch (error) {
    // Cut off in the middle of what has to be there.
    if (error instanceof RangeError) return null;
    throw error;
  }
}
const READERS: Record<string, (bytes: Buffer) => Pixels | null> = {
  'image/png': (bytes) => (bytes.toString('latin1', 12, 16) === 'IHDR' ? { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) } : null),
  'image/gif': (bytes) => ({ width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) }),
  'image/jpeg': jpeg, 'image/webp': webp,
};

/** Goes from one part to the next until the one that has the size. */
function jpeg(bytes: Buffer): Pixels | null {
  for (let at = 2; at < bytes.length;) {
    if (bytes.readUInt8(at) !== 0xff) return null;
    const kind = bytes.readUInt8(at + 1);
    // Any number of them may stand in front of a part.
    if (kind === 0xff) { at += 1; continue; }
    const isFrame = kind >= 0xc0 && kind <= 0xcf && kind !== 0xc4 && kind !== 0xc8 && kind !== 0xcc;
    if (isFrame) return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    // The points begin, and there was no size before them.
    if (kind === 0xda || kind === 0xd9) return null;
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  return null;
}
function webp(bytes: Buffer): Pixels | null {
  switch (bytes.toString('latin1', 12, 16)) {
    case 'VP8X': return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) };
    case 'VP8 ': return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
    case 'VP8L': { const packed = bytes.readUInt32LE(21); return { width: 1 + (packed & 0x3fff), height: 1 + ((packed >>> 14) & 0x3fff) }; }
    default: return null;
  }
}
