import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { backupListSchema, isBackupPlace, timeOfCopy } from '@sharetable/shared';
import type { BackupList } from '@sharetable/shared';
import { box, boxedSize, fileKeyIn, newFileKey, unbox } from '../../src/backup/box.ts';
import { DamagedKeyFile, WrongPassword, newKeyFile, openKeyFile, readKeyFile } from '../../src/backup/keyFile.ts';
import { listPieces, readList } from '../../src/backup/list.ts';
import { PIECE, readPieces, writePieces } from '../../src/backup/pieces.ts';
import { CHEAP_KEY, changeByte, folder } from './shelves.ts';

const [HEAD, STORED] = [68, PIECE + 16];
const setKey = randomBytes(32);
const under = (purpose: string) => ({ setKey, purpose });
const contentOf = (path: string, purpose = 'file:a'): Buffer => Buffer.concat([...unbox(readPieces(path), fileKeyIn(path, under(purpose)))]);
function boxOf(content: Buffer): string {
  const path = join(folder(), 'a.box');
  writePieces(path, box([content], under('file:a'), newFileKey()));
  return path;
}

describe('an encrypted file', () => {
  it('opens again with every length around a piece, and is as long as announced', () => {
    for (const size of [0, 1, PIECE - 1, PIECE, PIECE + 1, 2 * PIECE, 2 * PIECE + 5]) {
      const content = randomBytes(size);
      const path = boxOf(content);
      expect(contentOf(path).equals(content), `${size}`).toBe(true);
      expect(statSync(path).size).toBe(boxedSize(size));
    }
  });
  it('one changed byte anywhere is found', () => {
    const path = boxOf(randomBytes(PIECE + 100));
    const whole = readFileSync(path);
    for (const at of [0, 7, 8, 19, 20, 51, 52, 67, 68, 1000, HEAD + PIECE, HEAD + STORED - 1, HEAD + STORED, whole.length - 17, whole.length - 1]) {
      changeByte(path, at);
      expect(() => contentOf(path), `byte ${at}`).toThrow('does not open');
      writeFileSync(path, whole);
    }
  });
  it('pieces that changed places, are twice there or are missing are found, and so is a file that was cut off or is longer', () => {
    const path = boxOf(randomBytes(3 * PIECE + 100));
    const whole = readFileSync(path);
    const piece = (number: number): Buffer => whole.subarray(HEAD + number * STORED, HEAD + (number + 1) * STORED);
    const head = whole.subarray(0, HEAD);
    const wrong = {
      swapped: [head, piece(1), piece(0), piece(2), piece(3)], twice: [head, piece(0), piece(0), piece(2), piece(3)], 'one missing': [head, piece(0), piece(2), piece(3)],
      'cut off after a piece': [head, piece(0), piece(1), piece(2)], 'cut off in a piece': [head, piece(0), piece(1).subarray(0, 500)], 'only the head': [head], 'half a head': [head.subarray(0, 30)],
      'something at the end': [whole, Buffer.from('x')], 'the last piece twice': [whole, piece(3)], empty: [],
    };
    for (const [what, pieces] of Object.entries(wrong)) { writeFileSync(path, Buffer.concat(pieces)); expect(() => contentOf(path), what).toThrow('does not open'); }
  });
  it('under another name or with another key it doesn\'t open', () => {
    const path = boxOf(Buffer.from('content'));
    expect(() => contentOf(path, 'file:b')).toThrow('does not open');
    expect(() => fileKeyIn(path, { setKey: randomBytes(32), purpose: 'file:a' })).toThrow('does not open');
  });
  it('two files with the same content have nothing in common', () => {
    const content = Buffer.alloc(1000);
    expect(readFileSync(boxOf(content)).subarray(8).equals(readFileSync(boxOf(content)).subarray(8))).toBe(false);
  });
});

describe('the key, closed with the password', () => {
  const PASSWORD = 'Invented words, 17 of them';
  it('opens with the right password, however its signs are put together, and with no other', async () => {
    const installationKey = randomBytes(32);
    const { setKey: made, keyFile, set } = await newKeyFile('Grüne Wörter, 17 davon', installationKey, CHEAP_KEY);
    expect(await openKeyFile(keyFile, 'Gru\u0308ne Wo\u0308rter, 17 davon')).toEqual({ setKey: made, installationKey });
    expect(readKeyFile(keyFile).set).toBe(set);
    for (const wrong of ['grüne Wörter, 17 davon', '', 'x'.repeat(5000)]) await expect(openKeyFile(keyFile, wrong)).rejects.toThrow(WrongPassword);
    for (const secret of [made, installationKey]) for (const form of ['base64', 'base64url', 'hex', 'latin1'] as const) expect(keyFile).not.toContain(secret.toString(form));
  });
  it('every changed byte is called damaged and not a wrong password', async () => {
    const { keyFile } = await newKeyFile(PASSWORD, randomBytes(32), CHEAP_KEY);
    for (let at = 0; at < keyFile.length - 1; at++) {
      const other = keyFile[at] === 'A' ? 'B' : 'A';
      await expect(openKeyFile(`${keyFile.slice(0, at)}${other}${keyFile.slice(at + 1)}`, PASSWORD), `sign ${at}`).rejects.toThrow(DamagedKeyFile);
    }
    await expect(openKeyFile('', PASSWORD)).rejects.toThrow(DamagedKeyFile);
  });
  it('a cost that would fill the memory, or a weaker one, is refused before any work', async () => {
    const { keyFile } = await newKeyFile(PASSWORD, randomBytes(32), CHEAP_KEY);
    const { format, set, kdf, salt, nonce, closed, r, p } = JSON.parse(keyFile);
    for (const N of [2 ** 30, 2 ** 19, 3 * 2 ** 14, 1024]) {
      const sum = createHash('sha256').update(JSON.stringify([format, set, kdf, N, r, p, salt, nonce, closed])).digest('hex');
      await expect(openKeyFile(JSON.stringify({ format, set, kdf, N, r, p, salt, nonce, closed, sum }), PASSWORD)).rejects.toThrow(DamagedKeyFile);
    }
    // With a cost that is allowed but another one, the checksum can be made right again. The key still doesn't open.
    const sum = createHash('sha256').update(JSON.stringify([format, set, kdf, 2 ** 15, r, p, salt, nonce, closed])).digest('hex');
    await expect(openKeyFile(JSON.stringify({ format, set, kdf, N: 2 ** 15, r, p, salt, nonce, closed, sum }), PASSWORD)).rejects.toThrow(WrongPassword);
  });
  it('a wrong password takes as long as the right one, with the real cost', async () => {
    const { keyFile } = await newKeyFile(PASSWORD, randomBytes(32));
    const time = async (password: string): Promise<number> => { const began = performance.now(); await openKeyFile(keyFile, password).catch(() => undefined); return performance.now() - began; };
    const both: [number[], number[]] = [[], []];
    for (let turn = 0; turn < 4; turn++) { both[0].push(await time(PASSWORD)); both[1].push(await time('Invented words, 18 of them')); }
    const [right, wrong] = both.map((times) => Math.min(...times)) as [number, number];
    expect(right).toBeGreaterThan(80);
    expect(Math.abs(right - wrong) / right).toBeLessThan(0.35);
  });
});

describe('the list of a copy', () => {
  const name = `ab${'c'.repeat(62)}`;
  const file = { place: `attachments/ab/${name}`, name: `${'d'.repeat(64)}-01234567`, size: 3, sha256: 'e'.repeat(64), key: null, set: null };
  const list: BackupList = {
    format: 1, installation: 'a1b2c3d4e5f60718', copy: '2026-12-14T02-00-00Z-01234567', at: '2026-12-14T02:00:00.000Z', version: 6, database: { size: 1, sha256: 'f'.repeat(64), key: null }, keyFile: null, files: [file], missing: 0,
  };
  const key = 'A'.repeat(43);
  const closed: BackupList = { ...list, database: { ...list.database, key }, keyFile: { size: 1, sha256: 'a'.repeat(64) }, files: [{ ...file, key, set: 'a1b2c3d4e5f60718' }] };
  const stored = (value: BackupList, withKey: Buffer | null): string => { const path = join(folder(), 'list'); writePieces(path, listPieces(value, withKey)); return path; };
  it('comes back as it was, and one changed byte is found, with and without a password', () => {
    for (const [value, withKey] of [[list, null], [closed, setKey]] as const) {
      const path = stored(value, withKey);
      const from = { copy: list.copy, installation: list.installation, setKey: withKey };
      expect(readList(path, from)).toEqual(value);
      const whole = readFileSync(path);
      for (let at = 0; at < whole.length; at += 7) { changeByte(path, at); expect(() => readList(path, from), `byte ${at}`).toThrow('damaged'); writeFileSync(path, whole); }
      writeFileSync(path, whole.subarray(0, -1));
      expect(() => readList(path, from)).toThrow('damaged');
    }
  });
  it('one from another copy or another installation is no list for this place, nor an open one where an encrypted one should be', () => {
    const [open, shut] = [stored(list, null), stored(closed, setKey)];
    const from = { copy: list.copy, installation: list.installation };
    for (const path of [open, shut]) {
      const withKey = path === shut ? setKey : null;
      expect(() => readList(path, { ...from, copy: '2026-12-14T02-00-00Z-76543210', setKey: withKey })).toThrow('damaged');
      expect(() => readList(path, { ...from, installation: '00000000000000aa', setKey: withKey })).toThrow('damaged');
      expect(() => readList(path, { ...from, setKey: withKey ? null : setKey })).toThrow('damaged');
    }
  });
  it('places outside of the two folders are refused, and so is one place twice', () => {
    const wrong = [
      '../evil', '..\\evil', '/etc/evil', 'C:/evil', 'C:evil', '\\\\server\\share\\evil', '//server/evil', 'attachments/../evil', `attachments/ab/${name}/..`, 'attachments/ab/evil', `attachments/cd/${name}`, 'snapshots/../evil',
      'snapshots/a/../../evil', 'snapshots/./a', 'snapshots//a', 'snapshots', 'snapshots/', 'snapshots/a\\b', 'snapshots/a:b', 'snapshots/con', 'snapshots/NUL.box', 'snapshots/com1', 'snapshots/a.', 'snapshots/a ', 'snapshots/.a',
      'snapshots/a\0b', 'snapshots/a.part', 'sharetable.db', 'encryption.key', 'restoring', 'logs/a', '', 'Attachments/ab/x', 'snapshots/a/b/c/d/e',
    ];
    for (const place of wrong) {
      expect(isBackupPlace(place), JSON.stringify(place)).toBe(false);
      expect(backupListSchema.safeParse({ ...list, files: [{ ...file, place }] }).success, JSON.stringify(place)).toBe(false);
    }
    for (const place of [file.place, 'snapshots/one.box', 'snapshots/basAbc_1-2/2026-12-14T02-00.box']) expect(isBackupPlace(place), place).toBe(true);
    expect(backupListSchema.safeParse({ ...list, files: [file, file] }).success).toBe(false);
    expect(backupListSchema.safeParse({ ...list, files: [{ ...file, place: 'snapshots/A' }, { ...file, place: 'snapshots/a' }] }).success).toBe(false);
  });
  it('names of files and copies are only ours', () => {
    for (const wrong of ['../../evil', `${'d'.repeat(64)}`, `${'d'.repeat(64)}-01234567.exe`, `x/${file.name}`, 'evil']) expect(backupListSchema.safeParse({ ...list, files: [{ ...file, name: wrong }] }).success, wrong).toBe(false);
    for (const wrong of ['2026-old', 'letter.txt', '', '2026-13-14T02-00-00Z-01234567', '2026-02-30T02-00-00Z-01234567', '2026-12-14T24-00-00Z-01234567', '2026-12-14T02-00-00Z-0123456', '2026-12-14T02-00-00Z-01234567.part', 'x2026-12-14T02-00-00Z-01234567']) expect(timeOfCopy(wrong), wrong).toBeNull();
    expect(timeOfCopy(list.copy)).toBe(list.at);
  });
  it('encrypted only in part is refused', () => {
    expect(backupListSchema.safeParse({ ...closed, files: [file] }).success).toBe(false);
    expect(backupListSchema.safeParse({ ...list, database: closed.database }).success).toBe(false);
  });
});
