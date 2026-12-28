/** QR Code, byte mode, versions 1 to 10, error correction level M, ISO/IEC 18004. */

interface VersionInfo { total: number; ecPerBlock: number; blocks: number; align: readonly number[] }
/** Total codewords, EC per block, number of blocks, alignment pattern centres. */
const VERSIONS: readonly VersionInfo[] = [
  { total: 26, ecPerBlock: 10, blocks: 1, align: [] },
  { total: 44, ecPerBlock: 16, blocks: 1, align: [6, 18] },
  { total: 70, ecPerBlock: 26, blocks: 1, align: [6, 22] },
  { total: 100, ecPerBlock: 18, blocks: 2, align: [6, 26] },
  { total: 134, ecPerBlock: 24, blocks: 2, align: [6, 30] },
  { total: 172, ecPerBlock: 16, blocks: 4, align: [6, 34] },
  { total: 196, ecPerBlock: 18, blocks: 4, align: [6, 22, 38] },
  { total: 242, ecPerBlock: 22, blocks: 4, align: [6, 24, 42] },
  { total: 292, ecPerBlock: 22, blocks: 5, align: [6, 26, 46] },
  { total: 346, ecPerBlock: 26, blocks: 5, align: [6, 28, 50] },
];

// Galois field GF(256) with the QR polynomial x^8 + x^4 + x^3 + x^2 + 1.
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  GF_EXP[i] = x;
  GF_LOG[x] = i;
  x <<= 1;
  if ((x & 0x100) !== 0) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255] ?? 0;
const gfMul = (a: number, b: number): number =>
  a === 0 || b === 0 ? 0 : (GF_EXP[(GF_LOG[a] ?? 0) + (GF_LOG[b] ?? 0)] ?? 0);

/** Error correction codewords for one block of data codewords. */
export function reedSolomon(data: readonly number[], ecCount: number): number[] {
  let gen: number[] = [1];
  for (let i = 0; i < ecCount; i++) {
    const next = new Array<number>(gen.length + 1).fill(0);
    const factor = GF_EXP[i] ?? 0;
    for (let j = 0; j < gen.length; j++) {
      const value = gen[j] ?? 0;
      next[j] = (next[j] ?? 0) ^ value;
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(value, factor);
    }
    gen = next;
  }
  const rem = new Array<number>(ecCount).fill(0);
  for (const byte of data) {
    const factor = byte ^ (rem[0] ?? 0);
    rem.shift();
    rem.push(0);
    for (let i = 0; i < ecCount; i++) rem[i] = (rem[i] ?? 0) ^ gfMul(gen[i + 1] ?? 0, factor);
  }
  return rem;
}

/** The 15 format bits for error correction level M and a mask. */
export function formatBits(mask: number): number {
  const data = mask & 7;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}
function versionBits(version: number): number {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | rem;
}

function pickVersion(byteLength: number): number {
  for (let version = 1; version <= 10; version++) {
    const info = VERSIONS[version - 1];
    if (!info) continue;
    const dataBits = (info.total - info.ecPerBlock * info.blocks) * 8;
    if (4 + (version <= 9 ? 8 : 16) + byteLength * 8 <= dataBits) return version;
  }
  throw new Error('The text is too long for a QR code up to version 10.');
}
function dataCodewords(bytes: Uint8Array, version: number, total: number): number[] {
  const bits: number[] = [];
  const push = (value: number, length: number): void => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(4, 4);
  push(bytes.length, version <= 9 ? 8 : 16);
  for (const byte of bytes) push(byte, 8);
  const capacity = total * 8;
  for (let i = 0; i < 4 && bits.length < capacity; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let value = 0;
    for (let j = 0; j < 8; j++) value = (value << 1) | (bits[i + j] ?? 0);
    data.push(value);
  }
  for (let i = 0; data.length < total; i++) data.push(i % 2 === 0 ? 0xec : 0x11);
  return data;
}
function interleave(data: readonly number[], info: VersionInfo): number[] {
  const shortLen = Math.floor(data.length / info.blocks);
  const longCount = data.length % info.blocks;
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  let at = 0;
  for (let b = 0; b < info.blocks; b++) {
    const length = shortLen + (b >= info.blocks - longCount ? 1 : 0);
    const block = data.slice(at, at + length);
    at += length;
    dataBlocks.push(block);
    ecBlocks.push(reedSolomon(block, info.ecPerBlock));
  }
  const out: number[] = [];
  const maxData = Math.max(...dataBlocks.map((block) => block.length));
  for (let i = 0; i < maxData; i++) for (const block of dataBlocks) if (i < block.length) out.push(block[i] ?? 0);
  for (let i = 0; i < info.ecPerBlock; i++) for (const block of ecBlocks) out.push(block[i] ?? 0);
  return out;
}

function maskBit(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5: return (((x * y) % 2) + ((x * y) % 3)) === 0;
    case 6: return ((((x * y) % 2) + ((x * y) % 3)) % 2) === 0;
    case 7: return ((((x + y) % 2) + ((x * y) % 3)) % 2) === 0;
    default: return false;
  }
}

function buildBase(version: number, size: number): { matrix: boolean[][]; isFunction: boolean[][] } {
  const matrix = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const isFunction = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (x: number, y: number, dark: boolean): void => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const row = matrix[y];
    const fn = isFunction[y];
    if (!row || !fn) return;
    row[x] = dark;
    fn[x] = true;
  };
  const finder = (top: number, left: number): void => {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const inside = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
        const border = dx === 0 || dx === 6 || dy === 0 || dy === 6;
        const center = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
        set(left + dx, top + dy, inside && (border || center));
      }
    }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);
  for (let i = 8; i < size - 8; i++) {
    set(i, 6, i % 2 === 0);
    set(6, i, i % 2 === 0);
  }
  const info = VERSIONS[version - 1];
  const align = info?.align ?? [];
  for (let i = 0; i < align.length; i++) {
    for (let j = 0; j < align.length; j++) {
      const skip = (i === 0 && j === 0) || (i === 0 && j === align.length - 1) || (i === align.length - 1 && j === 0);
      if (skip) continue;
      const cy = align[i] ?? 0;
      const cx = align[j] ?? 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }
  for (let i = 0; i <= 5; i++) set(8, i, false);
  set(8, 7, false);
  set(8, 8, false);
  set(7, 8, false);
  for (let i = 9; i < 15; i++) set(14 - i, 8, false);
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, false);
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, false);
  set(8, size - 8, true);
  if (version >= 7) {
    const bits = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) !== 0;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, dark);
      set(b, a, dark);
    }
  }
  return { matrix, isFunction };
}
function drawFormat(matrix: boolean[][], size: number, mask: number): void {
  const bits = formatBits(mask);
  const set = (x: number, y: number, bit: number): void => {
    const row = matrix[y];
    if (row) row[x] = ((bits >>> bit) & 1) !== 0;
  };
  for (let i = 0; i <= 5; i++) set(8, i, i);
  set(8, 7, 6);
  set(8, 8, 7);
  set(7, 8, 8);
  for (let i = 9; i < 15; i++) set(14 - i, 8, i);
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, i);
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, i);
}
function placeData(matrix: boolean[][], isFunction: boolean[][], codewords: readonly number[], mask: number): void {
  const size = matrix.length;
  let bit = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = (((right + 1) & 2) === 0 ? size - 1 - vert : vert);
        const row = matrix[y];
        const fn = isFunction[y];
        if (!row || !fn || fn[x] === true) continue;
        const index = bit++;
        const raw = index < codewords.length * 8 && (((codewords[index >>> 3] ?? 0) >>> (7 - (index & 7))) & 1) !== 0;
        row[x] = raw !== maskBit(mask, x, y);
      }
    }
  }
}

function linePenalty(line: readonly boolean[]): number {
  let score = 0;
  let run = 1;
  for (let i = 1; i < line.length; i++) {
    if (line[i] === line[i - 1]) {
      run++;
      if (run === 5) score += 3;
      else if (run > 5) score += 1;
    } else run = 1;
  }
  const padded: boolean[] = [false, false, false, false, ...line, false, false, false, false];
  const before = [false, false, false, false, true, false, true, true, true, false, true];
  const after = [true, false, true, true, true, false, true, false, false, false, false];
  const matches = (at: number, pattern: readonly boolean[]): boolean => pattern.every((value, k) => padded[at + k] === value);
  for (let i = 0; i <= padded.length - 11; i++) {
    if (matches(i, before) || matches(i, after)) score += 40;
  }
  return score;
}
function penalty(matrix: readonly boolean[][]): number {
  const size = matrix.length;
  let score = 0;
  for (let y = 0; y < size; y++) score += linePenalty(matrix[y] ?? []);
  for (let x = 0; x < size; x++) {
    const column: boolean[] = [];
    for (let y = 0; y < size; y++) column.push(matrix[y]?.[x] ?? false);
    score += linePenalty(column);
  }
  for (let y = 0; y < size - 1; y++) {
    const upper = matrix[y] ?? [];
    const lower = matrix[y + 1] ?? [];
    for (let x = 0; x < size - 1; x++) {
      if (upper[x] === upper[x + 1] && upper[x] === lower[x] && upper[x] === lower[x + 1]) score += 3;
    }
  }
  let dark = 0;
  for (const row of matrix) for (const cell of row) if (cell) dark++;
  const total = size * size;
  score += Math.floor(Math.abs(dark * 20 - total * 10) / total) * 10;
  return score;
}

/** Encodes text as a QR symbol. `true` is a dark module, outer array is rows. */
export function encodeQr(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const version = pickVersion(bytes.length);
  const info = VERSIONS[version - 1];
  if (!info) throw new Error('Unknown QR version.');
  const total = info.total - info.ecPerBlock * info.blocks;
  const codewords = interleave(dataCodewords(bytes, version, total), info);
  const size = version * 4 + 17;
  const base = buildBase(version, size);
  let best: boolean[][] | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = base.matrix.map((row) => row.slice());
    placeData(candidate, base.isFunction, codewords, mask);
    drawFormat(candidate, size, mask);
    const score = penalty(candidate);
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  if (!best) throw new Error('No QR mask was made.');
  return best;
}
