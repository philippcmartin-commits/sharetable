/** The few parts of DER (ITU-T X.690) that a certificate needs. Everything is made here, nothing is read. */
const LONG_FORM = 0x80;

function length(bytes: number): Buffer {
  if (bytes < LONG_FORM) return Buffer.from([bytes]);
  const digits: number[] = [];
  for (let rest = bytes; rest > 0; rest = Math.floor(rest / 256)) digits.unshift(rest % 256);
  return Buffer.from([LONG_FORM | digits.length, ...digits]);
}
const tagged = (tag: number, ...parts: Buffer[]): Buffer => { const content = Buffer.concat(parts); return Buffer.concat([Buffer.from([tag]), length(content.length), content]); };

export const sequence = (...parts: Buffer[]): Buffer => tagged(0x30, ...parts);
export const set = (...parts: Buffer[]): Buffer => tagged(0x31, ...parts);
export const yes = tagged(0x01, Buffer.from([0xff]));
export const bits = (content: Buffer, unused = 0): Buffer => tagged(0x03, Buffer.from([unused]), content);
export const bytes = (content: Buffer): Buffer => tagged(0x04, content);
export const text = (value: string): Buffer => tagged(0x0c, Buffer.from(value, 'utf8'));
/** `[n]` around whole values. */
export const wrapped = (n: number, ...parts: Buffer[]): Buffer => tagged(0xa0 | n, ...parts);
/** `[n]` instead of the tag of a plain value. */
export const plain = (n: number, content: Buffer): Buffer => tagged(0x80 | n, content);

/** A positive number: without zeros in front, and with one where it would otherwise look negative. */
export function integer(value: Buffer | number): Buffer {
  let content = typeof value === 'number' ? Buffer.from([value]) : value;
  while (content.length > 1 && content[0] === 0) content = content.subarray(1);
  return tagged(0x02, (content[0] ?? 0) >= 0x80 ? Buffer.concat([Buffer.from([0]), content]) : content);
}

export function objectId(dotted: string): Buffer {
  const [first = 0, second = 0, ...rest] = dotted.split('.').map(Number);
  const digits = [first * 40 + second, ...rest].flatMap((part) => {
    const groups = [part % 128];
    for (let left = Math.floor(part / 128); left > 0; left = Math.floor(left / 128)) groups.unshift((left % 128) | 0x80);
    return groups;
  });
  return tagged(0x06, Buffer.from(digits));
}

/** Years up to 2049 are written short, later ones long. That is the rule for certificates, not a choice. */
export function time(date: Date): Buffer {
  const digits = date.toISOString().replace(/[-:T]/g, '').slice(0, 14);
  return date.getUTCFullYear() < 2050 ? tagged(0x17, Buffer.from(`${digits.slice(2)}Z`)) : tagged(0x18, Buffer.from(`${digits}Z`));
}
