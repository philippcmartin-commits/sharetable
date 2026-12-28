/** One value of a certificate. */
export interface Value { tag: number; content: Buffer }

/**
 * Reads the values that stand one after the other. Strict on purpose: only the one form that DER allows, so that no other program reads the same bytes in
 * another way than this one.
 */
export function readAll(bytes: Buffer): Value[] {
  const values: Value[] = [];
  for (let at = 0; at < bytes.length;) {
    const tag = bytes.readUInt8(at);
    if ((tag & 0x1f) === 0x1f) throw new Error('A tag of more than one byte');
    const first = bytes.readUInt8(at + 1);
    const digits = first < 0x80 ? 0 : first & 0x7f;
    if (first === 0x80 || digits > 3) throw new Error('A length that DER does not know');
    const length = digits === 0 ? first : bytes.readUIntBE(at + 2, digits);
    if (digits > 0 && length < (digits === 1 ? 0x80 : 256 ** (digits - 1))) throw new Error('A length that is written too long');
    const begin = at + 2 + digits;
    if (begin + length > bytes.length) throw new Error('A value that is cut off');
    values.push({ tag, content: bytes.subarray(begin, begin + length) });
    at = begin + length;
  }
  return values;
}
/** Exactly this one, and nothing behind it. */
export function readOne(bytes: Buffer, tag: number): Buffer {
  const [value, ...more] = readAll(bytes);
  if (!value || value.tag !== tag || more.length > 0) throw new Error(`Expected one value with the tag ${tag}`);
  return value.content;
}
