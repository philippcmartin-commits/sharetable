import { appendFileSync, mkdirSync, readdirSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isItsDay } from '../../src/backup/names.ts';
import { DAY, changeByte, doneOf, folder, newSet, place, problems } from './shelves.ts';

describe('older copies', () => {
  it('a file from the time of an older password can still be made again, because that key stays as long as a file needs it', async () => {
    const p = place();
    const old = await newSet('Invented words, 17 of them');
    p.sets.push(old);
    p.attach('the content');
    doneOf(await p.round());
    const [shared = ''] = p.stored();
    p.sets.push(await newSet('Other invented words, 17'));
    p.nextDay();
    const second = doneOf(await p.round({ keep: 1 }));
    expect([p.stored(), p.copies()]).toEqual([[shared], [second.name]]);
    // The server forgets whatever isn't in this list.
    expect(new Set(second.sets)).toEqual(new Set(p.sets.map(({ id }) => id)));

    for (const damage of [(path: string) => { appendFileSync(path, 'x'); }, (path: string) => { rmSync(path); }]) {
      damage(join(p.root, 'files', shared.slice(0, 2), shared));
      p.nextDay();
      expect(doneOf(await p.round())).toMatchObject({ damagedCopies: 0 });
      expect([p.good().includes(second.name), p.stored()]).toEqual([true, [shared]]);
    }
  });
  it('a file whose original is a folder by now is set aside, and the round goes on', async () => {
    const p = place();
    const path = p.attach('the content');
    doneOf(await p.round());
    const [stored = ''] = p.stored();
    appendFileSync(join(p.root, 'files', stored.slice(0, 2), stored), 'x');
    rmSync(join(p.data, path));
    mkdirSync(join(p.data, path));
    p.nextDay();
    expect(doneOf(await p.round())).toMatchObject({ copies: 1, damagedCopies: 1, filesMissing: 1 });
  });
  it.each([2, 3, 5])('where only %i stay, a damaged database is found before a good copy goes for it', async (keep) => {
    for (const start of [0, 1, 2]) {
      const p = place();
      p.clock.ms += start * DAY;
      const good = [];
      for (let day = 0; day < keep; day += 1, p.nextDay()) good.push(doneOf(await p.round({ keep })).name);
      const bad = good.at(-1) ?? '';
      changeByte(join(p.root, 'copies', bad, 'database'), 5000);
      // Until one that is older than it would go because of it.
      for (let day = 0; day < keep - 1; day += 1, p.nextDay()) {
        await p.round({ keep });
        if (isItsDay(bad, Math.floor(p.clock.ms / DAY), Math.max(1, keep - 1))) break;
      }
      expect(readdirSync(join(p.root, 'copies', bad))).toContain('database.damaged');
      p.nextDay();
      expect(doneOf(await p.round({ keep })).copies).toBe(keep);
    }
  }, 30_000);
});

describe('links in the folder with the copies', () => {
  it('one in place of a folder for files is not written through', async () => {
    const p = place();
    p.attach('the content');
    doneOf(await p.round());
    const [stored = ''] = p.stored();
    const [part, outside] = [join(p.root, 'files', stored.slice(0, 2)), folder()];
    renameSync(part, join(p.root, 'aside'));
    symlinkSync(outside, part, 'junction');
    p.nextDay();
    expect(problems(await p.round())).toEqual(['failed']);
    expect(readdirSync(outside)).toEqual([]);
  });
});
