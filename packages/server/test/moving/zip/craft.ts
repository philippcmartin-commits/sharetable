import { crc32, deflateRawSync } from 'node:zlib';

/** One entry by hand. What isn't said is right; what is said stands there, also if it is a lie. */
export interface Crafted {
  name: string; text?: string | Buffer; method?: number; flags?: number; attributes?: number; crc?: number; size?: number; packed?: number; madeBy?: number;
  /** Bytes instead of the packed text. */ body?: Buffer; /** In front of the entry only. */ local?: { name?: string; method?: number; crc?: number; size?: number; flags?: number }; extra?: Buffer;
  /** Another place than the real one. */ offset?: number;
}
export interface Around { comment?: Buffer; count?: number; before?: Buffer; start?: number; length?: number; disk?: number; /** Between the directory and its end. */ gap?: Buffer }

export function craft(entries: readonly Crafted[], { comment = Buffer.alloc(0), count = entries.length, before = Buffer.alloc(0), start, length, disk = 0, gap = Buffer.alloc(0) }: Around = {}): Buffer {
  const [parts, listed]: [Buffer[], Buffer[]] = [[before], []];
  let at = before.length;
  for (const one of entries) {
    const text = Buffer.from(one.text ?? '');
    const { method = 8, flags = 0, attributes = 0, madeBy = 20, extra = Buffer.alloc(0) } = one;
    const body = one.body ?? (method === 8 ? deflateRawSync(text) : text);
    const [crc, packed, size] = [one.crc ?? crc32(text), one.packed ?? body.length, one.size ?? text.length];
    const [name, localName] = [Buffer.from(one.name), Buffer.from(one.local?.name ?? one.name)];
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(one.local?.flags ?? flags, 6);
    local.writeUInt16LE(one.local?.method ?? method, 8);
    [one.local?.crc ?? crc, packed, one.local?.size ?? size].forEach((value, index) => { local.writeUInt32LE(value, 14 + index * 4); });
    local.writeUInt16LE(localName.length, 26);
    local.writeUInt16LE(extra.length, 28);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    [madeBy, 20, flags, method].forEach((value, index) => { head.writeUInt16LE(value, 4 + index * 2); });
    [crc, packed, size].forEach((value, index) => { head.writeUInt32LE(value, 16 + index * 4); });
    head.writeUInt16LE(name.length, 28);
    head.writeUInt32LE(attributes, 38);
    head.writeUInt32LE(one.offset ?? at, 42);
    parts.push(local, localName, extra, body);
    listed.push(head, name);
    at += 30 + localName.length + extra.length + body.length;
  }
  const directory = Buffer.concat(listed);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(disk, 4);
  for (const place of [8, 10]) end.writeUInt16LE(Math.min(count, 0xffff), place);
  end.writeUInt32LE(length ?? directory.length, 12);
  end.writeUInt32LE(start ?? at, 16);
  end.writeUInt16LE(comment.length, 20);
  return Buffer.concat([...parts, directory, gap, end, comment]);
}
