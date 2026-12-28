import { describe, expect, it } from 'vitest';
import { encodeQr, formatBits, reedSolomon } from '../../src/parts/qr.ts';

const FORMAT_M = [
  '101010000010010', '101000100100101', '101111001111100', '101101101001011',
  '100010111111001', '100000011001110', '100111110010111', '100101010100000',
];
const VERSIONS_M = [
  { data: 16, ec: 10, blocks: 1, align: [] as number[] },
  { data: 28, ec: 16, blocks: 1, align: [6, 18] },
  { data: 44, ec: 26, blocks: 1, align: [6, 22] },
  { data: 64, ec: 18, blocks: 2, align: [6, 26] },
  { data: 86, ec: 24, blocks: 2, align: [6, 30] },
  { data: 108, ec: 16, blocks: 4, align: [6, 34] },
  { data: 124, ec: 18, blocks: 4, align: [6, 22, 38] },
  { data: 154, ec: 22, blocks: 4, align: [6, 24, 42] },
  { data: 182, ec: 22, blocks: 5, align: [6, 26, 46] },
  { data: 216, ec: 26, blocks: 5, align: [6, 28, 50] },
];

function maskAt(mask: number, x: number, y: number): boolean {
  if (mask === 0) return (x + y) % 2 === 0;
  if (mask === 1) return y % 2 === 0;
  if (mask === 2) return x % 3 === 0;
  if (mask === 3) return (x + y) % 3 === 0;
  if (mask === 4) return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
  if (mask === 5) return ((x * y) % 2) + ((x * y) % 3) === 0;
  if (mask === 6) return ((((x * y) % 2) + ((x * y) % 3)) % 2) === 0;
  return ((((x + y) % 2) + ((x * y) % 3)) % 2) === 0;
}

function functionMask(size: number, version: number): boolean[][] {
  const fn = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (x: number, y: number): void => {
    if (x >= 0 && y >= 0 && x < size && y < size) fn[y]![x] = true;
  };
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      set(x, y);
      set(size - 1 - x, y);
      set(x, size - 1 - y);
    }
  }
  for (let i = 0; i < size; i++) {
    set(i, 6);
    set(6, i);
  }
  const align = VERSIONS_M[version - 1]?.align ?? [];
  for (let i = 0; i < align.length; i++) {
    for (let j = 0; j < align.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === align.length - 1) || (i === align.length - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) set((align[j] ?? 0) + dx, (align[i] ?? 0) + dy);
      }
    }
  }
  for (let i = 0; i < 9; i++) {
    set(8, i);
    set(i, 8);
  }
  for (let i = 0; i < 8; i++) {
    set(size - 1 - i, 8);
    set(8, size - 1 - i);
  }
  if (version >= 7) {
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b);
      set(b, a);
    }
  }
  return fn;
}

function readFormat(matrix: boolean[][]): { first: number; second: number } {
  const size = matrix.length;
  let first = 0;
  for (let i = 0; i <= 5; i++) if (matrix[i]?.[8]) first |= 1 << i;
  if (matrix[7]?.[8]) first |= 1 << 6;
  if (matrix[8]?.[8]) first |= 1 << 7;
  if (matrix[8]?.[7]) first |= 1 << 8;
  for (let i = 9; i < 15; i++) if (matrix[8]?.[14 - i]) first |= 1 << i;
  let second = 0;
  for (let i = 0; i < 8; i++) if (matrix[8]?.[size - 1 - i]) second |= 1 << i;
  for (let i = 8; i < 15; i++) if (matrix[size - 15 + i]?.[8]) second |= 1 << i;
  return { first, second };
}

function decodeQr(matrix: boolean[][]): string {
  const size = matrix.length;
  const version = (size - 17) / 4;
  const info = VERSIONS_M[version - 1];
  if (!info) throw new Error('Unknown version');
  const { first, second } = readFormat(matrix);
  if (first !== second) throw new Error('The two format copies differ');
  const data = (first ^ 0x5412) >>> 10;
  if ((data >>> 3) !== 0) throw new Error('Not level M');
  const mask = data & 7;
  const fn = functionMask(size, version);
  const bits: number[] = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = (((right + 1) & 2) === 0 ? size - 1 - vert : vert);
        if (fn[y]?.[x] !== true) bits.push((matrix[y]?.[x] ?? false) !== maskAt(mask, x, y) ? 1 : 0);
      }
    }
  }
  const total = info.data + info.ec * info.blocks;
  const codewords: number[] = [];
  for (let i = 0; i < total; i++) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | (bits[i * 8 + j] ?? 0);
    codewords.push(byte);
  }
  const shortLen = Math.floor(info.data / info.blocks);
  const longCount = info.data % info.blocks;
  const lengths = Array.from({ length: info.blocks }, (_, b) => shortLen + (b >= info.blocks - longCount ? 1 : 0));
  const blocks = lengths.map(() => [] as number[]);
  let at = 0;
  for (let i = 0; i <= shortLen; i++) {
    for (let b = 0; b < info.blocks; b++) {
      if (i < (lengths[b] ?? 0)) {
        blocks[b]?.push(codewords[at] ?? 0);
        at++;
      }
    }
  }
  const packed = blocks.flat();
  let pos = 0;
  const readBits = (count: number): number => {
    let value = 0;
    for (let i = 0; i < count; i++) {
      value = (value << 1) | (((packed[pos >> 3] ?? 0) >>> (7 - (pos & 7))) & 1);
      pos++;
    }
    return value;
  };
  if (readBits(4) !== 4) throw new Error('Not byte mode');
  const count = readBits(version <= 9 ? 8 : 16);
  const bytes = new Uint8Array(count);
  for (let i = 0; i < count; i++) bytes[i] = readBits(8);
  return new TextDecoder().decode(bytes);
}

describe('QR code', () => {
  it('writes the published format bits for level M', () => {
    for (let mask = 0; mask < 8; mask++) {
      expect(formatBits(mask).toString(2).padStart(15, '0')).toBe(FORMAT_M[mask]);
    }
  });

  it('makes the published Reed-Solomon codewords for HELLO WORLD 1-M', () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(reedSolomon(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it('places finders, separators, timing and format bits', () => {
    const matrix = encodeQr('hi');
    expect(matrix.length).toBe(21);
    const finder = (top: number, left: number): void => {
      for (let dy = 0; dy < 7; dy++) {
        for (let dx = 0; dx < 7; dx++) {
          const border = dx === 0 || dx === 6 || dy === 0 || dy === 6;
          const center = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
          expect(matrix[top + dy]?.[left + dx]).toBe(border || center);
        }
      }
    };
    finder(0, 0);
    finder(0, 14);
    finder(14, 0);
    for (let i = 0; i < 8; i++) {
      expect(matrix[7]?.[i]).toBe(false);
      expect(matrix[i]?.[7]).toBe(false);
      expect(matrix[7]?.[20 - i]).toBe(false);
      expect(matrix[i]?.[13]).toBe(false);
      expect(matrix[13]?.[i]).toBe(false);
      expect(matrix[20 - i]?.[7]).toBe(false);
    }
    for (let i = 8; i <= 12; i++) {
      expect(matrix[6]?.[i]).toBe(i % 2 === 0);
      expect(matrix[i]?.[6]).toBe(i % 2 === 0);
    }
    const { first, second } = readFormat(matrix);
    expect(first).toBe(second);
    const format = (first ^ 0x5412) >>> 10;
    expect(format >>> 3).toBe(0);
    expect(first).toBe(formatBits(format & 7));
    expect(matrix[13]?.[8]).toBe(true);
  });

  it('places alignment patterns in version 2', () => {
    const matrix = encodeQr('x'.repeat(15));
    expect(matrix.length).toBe(25);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        expect(matrix[18 + dy]?.[18 + dx]).toBe(Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  });

  it.each([
    [122, '000111110010010100'],
    [123, '001000010110111100'],
    [180, '001001101010011001'],
    [181, '001010010011010011'],
    [213, '001010010011010011'],
  ])('writes the version information for %i bytes', (length, expected) => {
    const matrix = encodeQr('x'.repeat(length));
    const size = matrix.length;
    let first = 0;
    let second = 0;
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      if (matrix[b]?.[a]) first |= 1 << i;
      if (matrix[a]?.[b]) second |= 1 << i;
    }
    expect(first.toString(2).padStart(18, '0')).toBe(expected);
    expect(second.toString(2).padStart(18, '0')).toBe(expected);
  });

  it.each([
    ['hi', 21],
    ['x'.repeat(14), 21],
    ['x'.repeat(15), 25],
    ['otpauth://totp/ShareTable:alice@example.com?secret=JBSWY3DPEHPK3PXP&issuer=ShareTable', 41],
    ['x'.repeat(122), 45],
    ['x'.repeat(123), 49],
    ['x'.repeat(180), 53],
    ['x'.repeat(181), 57],
    ['x'.repeat(213), 57],
  ])('reads back %#', (text, size) => {
    const matrix = encodeQr(text);
    expect(matrix.length).toBe(size);
    expect(decodeQr(matrix)).toBe(text);
  });

  it('refuses text that does not fit in version 10', () => {
    expect(() => encodeQr('x'.repeat(214))).toThrow(/too long/i);
  });
});
