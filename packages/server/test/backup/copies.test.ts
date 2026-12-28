import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { takeSnapshot } from '../../src/data/backups/snapshot.ts';
import { changeByte, contentOf, doneOf, folder, newSet, place, problems, stopped } from './shelves.ts';

it('one a day: files are stored once, the last ones stay, and what no copy needs goes', async () => {
  const p = place();
  const [stays, leaves] = [p.attach('stays'), p.attach('leaves')];
  p.put('snapshots/bas/one.box', 'a packed base');
  const first = doneOf(await p.round({ keep: 2 }));
  expect(first).toMatchObject({ copies: 1, damagedCopies: 0, openCopies: 1, filesMissing: 0 });
  const files = p.stored();
  expect(files).toHaveLength(3);
  p.nextDay();
  rmSync(join(p.data, leaves));
  p.db.prepare('DELETE FROM attachments WHERE storage_name = ?').run(leaves.slice(-64));
  await p.round({ keep: 2 });
  expect(p.stored()).toEqual(files);
  p.nextDay();
  expect(doneOf(await p.round({ keep: 2 })).copies).toBe(2);
  expect(p.stored()).toHaveLength(2);
  expect(p.copies()).toHaveLength(2);
  expect(p.copies()).not.toContain(first.name);
  expect(readFileSync(join(p.data, stays), 'utf8')).toBe('stays');
});
it('the database in a copy has everything up to that moment and is a plain file', async () => {
  const p = place();
  p.db.exec("UPDATE bases SET name = 'Before'");
  const { name } = doneOf(await p.round());
  p.db.exec("UPDATE bases SET name = 'After'");
  const copy = new DatabaseSync(join(p.root, 'copies', name, 'database'), { readOnly: true });
  expect(copy.prepare('SELECT name FROM bases').get()).toEqual({ name: 'Before' });
  copy.close();
  expect(existsSync(join(p.data, 'backups/work'))).toBe(false);
});
it('forty states in a row, with nothing else going on: none of them waits for something that never comes', async () => {
  const p = place();
  const began = performance.now();
  for (let at = 0; at < 40; at++) await takeSnapshot(join(p.data, 'sharetable.db'), join(p.target, `${at}`), () => {});
  expect(performance.now() - began).toBeLessThan(20_000);
});
it('a file the database names but nobody has is said, and so is one that differs from what the database says', async () => {
  const p = place();
  rmSync(join(p.data, p.attach('gone')));
  writeFileSync(join(p.data, p.attach('right')), 'wrong');
  expect(doneOf(await p.round())).toMatchObject({ copies: 1, filesMissing: 2 });
});
it('files whose names are not ours are neither taken along nor touched', async () => {
  const p = place();
  p.put(`attachments/ab/ab${'c'.repeat(62)}.part`, 'half an upload');
  p.put('attachments/notes.txt', 'by hand');
  p.put('snapshots/a b.txt', 'by hand');
  await p.round();
  expect(p.stored()).toEqual([]);
});

describe('nothing in the folder that is not ours is touched', () => {
  it('beside our place, inside it, and in the place of another installation', async () => {
    const p = place();
    p.attach('one');
    await p.round({ installation: '00000000000000aa', keep: 1 });
    writeFileSync(join(p.target, 'holiday.jpg'), 'x');
    mkdirSync(join(p.target, 'sharetable-notes'));
    writeFileSync(join(p.target, 'sharetable-notes', 'list'), 'x');
    const foreign = contentOf(p.target);
    await p.round({ keep: 1 });
    const inside = { [`copies/letter.txt`]: 'x', [`files/ab/letter.txt`]: 'x', [`files/letters/one.part`]: 'x', [`copies/2026-old.part/a`]: 'x', [`copies/${p.copies()[0]}/mine.txt`]: 'x' };
    for (const [name, text] of Object.entries(inside)) { mkdirSync(join(p.root, name, '..'), { recursive: true }); writeFileSync(join(p.root, name), text); }
    const [old = ''] = p.copies();
    for (let day = 0; day < 3; day++) { p.nextDay(); expect(problems(await p.round({ keep: 1 }))).toEqual(['done']); }
    expect(contentOf(p.target)).toMatchObject(foreign);
    for (const name of Object.keys(inside)) expect([name, name.replace(old, `${old}.gone`)].some((one) => existsSync(join(p.root, one))), name).toBe(true);
    expect(existsSync(join(p.root, 'copies', `${old}.gone`, 'database'))).toBe(false);
  });
  it('a link in our place is not followed', async () => {
    const p = place();
    p.attach('one');
    await p.round();
    const outside = folder();
    writeFileSync(join(outside, 'precious'), 'x');
    rmSync(join(p.root, 'files'), { recursive: true });
    symlinkSync(outside, join(p.root, 'files'), 'junction');
    p.nextDay();
    expect(problems(await p.round({ keep: 1 }))).not.toEqual(['done']);
    expect(contentOf(outside)).toEqual({ precious: expect.any(String) });
  });
});

describe('stopped, full or gone in the middle', () => {
  it.each([false, true])('at every step: no half copy counts, the good ones stay, and the next round puts it right (password: %s)', async (withPassword) => {
    const p = place();
    if (withPassword) p.sets.push(await newSet('Invented words, 17 of them'));
    p.attach('one');
    await p.round({ keep: 2 });
    p.nextDay();
    await p.round({ keep: 2 });
    const steps: string[] = [];
    p.nextDay();
    p.attach('two');
    p.attach('three');
    // The first go only learns the names of the steps, on another folder.
    const elsewhere = folder();
    for (let day = 0; day < 3; day++) await p.round({ keep: 2, folders: [{ id: 'x', path: elsewhere }], nowMs: p.clock.ms + day, onStep: (name) => { steps.push(name); } });
    const names = [...new Set(steps)];
    expect(names).toEqual(expect.arrayContaining(['snapshot', 'check', 'rests', 'older files', 'files', 'file', 'database', 'key', 'list', 'try', 'name', 'old copies', 'old copy', 'unused files']));
    for (const [at, step] of names.entries()) {
      p.clock.ms += 1000;
      // So that there is a file to copy each time.
      p.put(`snapshots/bas/${at}`, step);
      const before = p.good();
      const outcome = problems(await p.round({ keep: 2, onStep: (name) => { if (name === step) stopped(); } }));
      expect(outcome, step).toEqual([expect.not.stringMatching('^done$')]);
      const after = p.good();
      expect(after.length, `good copies after "${step}"`).toBeGreaterThanOrEqual(2);
      if (!['old copies', 'old copy', 'unused files'].includes(step)) expect(after, step).toEqual(before);
      // Every second time without a good round between, so that rests meet rests.
      if (at % 2 === 0) { p.clock.ms += 1000; expect(problems(await p.round({ keep: 2 })), `after "${step}"`).toEqual(['done']); }
    }
    p.nextDay();
    expect(doneOf(await p.round({ keep: 2 }))).toMatchObject({ copies: 2, damagedCopies: 0 });
    expect([...p.stored(), ...p.copies()].filter((name) => /\.(part|gone|damaged)$/.test(name))).toEqual([]);
    expect(p.stored()).toHaveLength(3 + names.length);
  });
  it('a file that was finished before the stop is not copied again', async () => {
    const p = place();
    p.sets.push(await newSet('Invented words, 17 of them'));
    p.attach('one');
    p.attach('two');
    let files = 0;
    await p.round({ onStep: (name) => { if (name === 'database') stopped(); } });
    const left = p.stored();
    expect(left).toHaveLength(2);
    await p.round({ onStep: (name) => { if (name === 'file') files++; } });
    expect(files).toBe(0);
    expect(p.stored()).toEqual(left);
  });
  it('no space: said before anything is written, here and there', async () => {
    const p = place();
    p.attach('one');
    expect(problems(await p.round({ freeBytes: () => 1000 }))).toEqual(['noSpaceHere']);
    expect(problems(await p.round({ freeBytes: (path) => (path === p.data ? 1e12 : 1000) }))).toEqual(['noSpace']);
    expect([...p.stored(), ...p.copies()]).toEqual([]);
  });
  it('the disk says "full" in the middle of a file', async () => {
    const p = place();
    await p.round();
    const good = p.good();
    p.attach('x'.repeat(3_000_000));
    p.nextDay();
    let calls = 0;
    const full = (): void => { if (++calls === 5) throw Object.assign(new Error('full'), { code: 'ENOSPC' }); };
    expect(problems(await p.round({ onBytes: full }))).toEqual(['noSpace']);
    expect(p.good()).toEqual(good);
    p.nextDay();
    expect(problems(await p.round())).toEqual(['done']);
  });
  it('one folder is out: the others get their copy, and it is made there later. One that vanishes in the middle is said as missing', async () => {
    const p = place();
    p.attach('one');
    const [stick, other] = [join(folder(), 'stick'), folder()];
    const folders = [{ id: 'a', path: stick }, { id: 'b', path: other }];
    const both = await p.round({ folders });
    expect(both.map((one) => [one.id, 'done' in one ? 'done' : one.problem]).sort()).toEqual([['a', 'folderMissing'], ['b', 'done']]);
    expect(existsSync(stick)).toBe(false);
    mkdirSync(stick);
    let hasGone = false;
    const gone = await p.round({ folders, onStep: (name) => { if (name === 'list' && !hasGone) { hasGone = true; renameSync(stick, `${stick}-out`); } } });
    expect(problems(gone)).toEqual(process.platform === 'win32' && existsSync(stick) ? expect.anything() : ['folderMissing', 'done']);
  });
  it('two rounds in the same folder: the second one stays out', async () => {
    const p = place();
    let second: unknown;
    await p.round({ onStep: (name) => { if (name === 'list') second ??= p.round({ data: p.data }); } }).catch(() => undefined);
    // Both use the same place for the snapshot, which only one server at a time can do. The lock of the folder is what is meant here.
    const { holdFolder } = await import('../../src/data/backups/hold.ts');
    const held = holdFolder(join(p.root, 'lock'));
    expect(held).not.toBeNull();
    await second;
    expect(problems(await p.round())).toEqual(['inUse']);
    held?.release();
    expect(problems(await p.round())).toEqual(['done']);
  });
});

describe('a byte changes afterwards', () => {
  const flipIn = (path: string): void => { changeByte(path, Math.floor(statSync(path).size / 2)); };
  /** Everything is tried within 14 days. */
  const twoWeeks = async (p: ReturnType<typeof place>) => { let last; for (let day = 0; day < 14; day++) { p.nextDay(); last = doneOf(await p.round({ keep: 30 })); } return last; };
  it.each([false, true])('in a file: it is made again from the data folder, to the last byte (password: %s)', async (withPassword) => {
    const p = place();
    if (withPassword) p.sets.push(await newSet('Invented words, 17 of them'));
    p.attach('x'.repeat(2_500_000));
    await p.round();
    const [name = ''] = p.stored();
    const path = join(p.root, 'files', name.slice(0, 2), name);
    const before = readFileSync(path);
    flipIn(path);
    expect(await twoWeeks(p)).toMatchObject({ copies: 15, damagedCopies: 0 });
    expect(readFileSync(path).equals(before)).toBe(true);
  });
  it('in a file whose original is gone: the copies that need it don\'t count any more, the others do', async () => {
    const p = place();
    const place1 = p.attach('one');
    await p.round();
    p.db.exec('DELETE FROM attachments');
    rmSync(join(p.data, place1));
    const [name = ''] = p.stored();
    flipIn(join(p.root, 'files', name.slice(0, 2), name));
    expect(await twoWeeks(p)).toMatchObject({ copies: 14, damagedCopies: 1 });
    expect(p.stored()).toEqual([`${name}.damaged`]);
  });
  it('in the database, the list or the key: that copy doesn\'t count any more', async () => {
    for (const part of ['database', 'list', 'key']) {
      const p = place();
      p.sets.push(await newSet('Invented words, 17 of them'));
      p.attach('one');
      const { name } = doneOf(await p.round());
      flipIn(join(p.root, 'copies', name, part));
      expect(await twoWeeks(p), part).toMatchObject({ copies: 14, damagedCopies: 1 });
    }
  });
  it('a damaged copy pushes no good one out', async () => {
    const p = place();
    const first = doneOf(await p.round({ keep: 2 }));
    p.nextDay();
    const second = doneOf(await p.round({ keep: 2 }));
    writeFileSync(join(p.root, 'copies', second.name, 'list'), 'rubbish');
    p.nextDay();
    expect(doneOf(await p.round({ keep: 2 }))).toMatchObject({ copies: 2, damagedCopies: 1 });
    expect(p.good()).toContain(first.name);
  });
  it('a damaged database here never becomes a copy', async () => {
    const p = place();
    await p.round();
    p.db.exec('PRAGMA writable_schema = ON; PRAGMA foreign_keys = OFF');
    p.db.exec("INSERT INTO attachments (id, field_id, storage_name, filename, media_type, size, sha256, uploaded_at) VALUES ('x', 'nowhere', 'x', 'a', 'a', 1, 'a', 't')");
    p.nextDay();
    expect(problems(await p.round())).toEqual(['databaseDamaged']);
    expect(p.good()).toHaveLength(1);
  });
});

describe('with a password', () => {
  it('nothing that lies there says anything, and a new password uses the same files', async () => {
    const p = place();
    p.db.exec("UPDATE bases SET name = 'Topsecret base'");
    const file = p.attach('Topsecret content');
    p.sets.push(await newSet('Invented words, 17 of them'));
    await p.round();
    const files = p.stored();
    const everything = (): string => Object.keys(contentOf(p.root)).map((name) => `${name}\n${readFileSync(join(p.root, name), 'latin1')}`).join('\n');
    for (const word of ['Topsecret', 'SQLite format', 'attachments', file.slice(-64), p.sets[0]?.id ? Buffer.from(p.sets[0].setKey).toString('latin1') : '']) expect(everything()).not.toContain(word);
    p.sets.push(await newSet('Other words, 17 of them'));
    p.nextDay();
    expect(doneOf(await p.round())).toMatchObject({ copies: 2, sets: expect.arrayContaining(p.sets.map(({ id }) => id)) });
    expect(p.stored()).toEqual(files);
  });
  it('a file that lies open is not used for an encrypted copy, nor the other way round', async () => {
    const p = place();
    p.attach('one');
    await p.round();
    p.nextDay();
    const set = await newSet('Invented words, 17 of them');
    p.sets.push(set);
    expect(doneOf(await p.round())).toMatchObject({ copies: 2, openCopies: 1 });
    p.nextDay();
    await p.round({ set: null });
    expect(p.stored().map((name) => name.endsWith('.box')).sort()).toEqual([false, true]);
  });
  it('as long as a copy can\'t be read, no file is removed', async () => {
    const p = place();
    const file = p.attach('one');
    p.sets.push(await newSet('Invented words, 17 of them'));
    await p.round();
    p.db.exec('DELETE FROM attachments');
    rmSync(join(p.data, file));
    p.sets.splice(0, 1, await newSet('Other words, 17 of them'));
    p.nextDay();
    await p.round();
    expect(p.stored()).toHaveLength(1);
  });
});
it('a clock that ran ahead for a day doesn\'t hold back the copies of the next years', async () => {
  const p = place();
  const right = p.clock.ms;
  p.clock.ms = Date.parse('2031-01-01T00:00:00.000Z');
  await p.round({ keep: 2 });
  p.clock.ms = right;
  for (let day = 0; day < 4; day++) { await p.round({ keep: 2 }); p.nextDay(); }
  expect(p.good().filter((name) => name.startsWith('2026'))).toHaveLength(2);
});
