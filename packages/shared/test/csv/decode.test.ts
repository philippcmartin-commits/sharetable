import { describe, expect, it } from 'vitest';
import { EncodingFinder, decodeBytes } from '../../src/csv/decode.ts';

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);
const withMark = (mark: readonly number[], text: string): Uint8Array => {
  const body = utf8(text);
  const out = new Uint8Array(mark.length + body.length);
  out.set(mark);
  out.set(body, mark.length);
  return out;
};
const utf16 = (text: string, big: boolean): Uint8Array => {
  const out = new Uint8Array(2 + text.length * 2);
  out[0] = big ? 0xfe : 0xff;
  out[1] = big ? 0xff : 0xfe;
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    out[2 + at * 2] = big ? code >> 8 : code & 0xff;
    out[3 + at * 2] = big ? code & 0xff : code >> 8;
  }
  return out;
};

describe('reading a file as text', () => {
  it('reads UTF-8 without a mark', () => {
    expect(decodeBytes(utf8('a,b\n1,2'))).toEqual({ text: 'a,b\n1,2', encoding: 'utf8', note: null });
  });
  it('removes a UTF-8 mark', () => {
    expect(decodeBytes(withMark([0xef, 0xbb, 0xbf], 'a,b'))).toEqual({ text: 'a,b', encoding: 'utf8', note: null });
  });
  it('keeps unicode text', () => {
    const text = 'café,😀\r\nnaïve';
    expect(decodeBytes(utf8(text)).text).toBe(text);
  });
  it('reads UTF-16LE with a mark', () => {
    expect(decodeBytes(utf16('a,b\r\n1,2', false))).toEqual({ text: 'a,b\r\n1,2', encoding: 'utf16le', note: null });
  });
  it('reads UTF-16BE with a mark', () => {
    expect(decodeBytes(utf16('café,😀', true))).toEqual({ text: 'café,😀', encoding: 'utf16be', note: null });
  });
  it.each([['utf16le', false], ['utf16be', true]] as const)('knows %s without a mark', (encoding, big) => {
    expect(decodeBytes(utf16('name,city\r\nMüller,Köln', big).subarray(2))).toEqual({ text: 'name,city\r\nMüller,Köln', encoding, note: null });
  });
  it('finds a sign that is cut in two by the pieces, and a mistake at the very end', () => {
    const whole = utf8('naïve,€');
    const inPieces = (bytes: Uint8Array): string => { const finder = new EncodingFinder(); for (const byte of bytes) finder.write(Uint8Array.of(byte)); return finder.end(); };
    expect(inPieces(whole)).toBe('utf8');
    expect(inPieces(Uint8Array.of(...utf8('naive,'), 0xef))).toBe('windows1252');
  });
  it('stays with UTF-8 if only a few places are broken, and says how many', () => {
    const broken = Uint8Array.of(...utf8('Müller,Köln\nWeiß,'), 0xe9, ...utf8('\nŻółw,x'));
    const { text, encoding, note } = decodeBytes(broken);
    expect([text, encoding]).toEqual(['Müller,Köln\nWeiß,\ufffd\nŻółw,x', 'utf8']);
    expect(note).toContain('One character');
    const finder = new EncodingFinder();
    for (const byte of broken) finder.write(Uint8Array.of(byte));
    expect([finder.end(), finder.unreadable]).toEqual(['utf8', 1]);
    expect(decodeBytes(Uint8Array.of(...utf8('ü'), 0xe9, 0xe8, 0xea)).encoding).toBe('windows1252');
    expect(decodeBytes(withMark([0xef, 0xbb, 0xbf], 'a')).note).toBeNull();
    expect(decodeBytes(Uint8Array.of(0xef, 0xbb, 0xbf, 0x61, 0xe9)).encoding).toBe('utf8');
  });
  it('doesn’t count a sign for something unreadable that the file really has', () => { expect(decodeBytes(utf8('a\ufffdb')).note).toBeNull(); });
  it('reads invalid UTF-8 as Windows-1252 and says so', () => {
    const decoded = decodeBytes(new Uint8Array([0x63, 0x61, 0x66, 0xe9]));
    expect(decoded.text).toBe('café');
    expect(decoded.encoding).toBe('windows1252');
    expect(decoded.note).toContain('Windows-1252');
  });
  it('reads a Windows-1252 euro sign', () => {
    const decoded = decodeBytes(new Uint8Array([0x80]));
    expect(decoded.text).toBe('€');
    expect(decoded.note).not.toBeNull();
  });
  it('reads empty bytes', () => {
    expect(decodeBytes(new Uint8Array())).toEqual({ text: '', encoding: 'utf8', note: null });
  });
});
