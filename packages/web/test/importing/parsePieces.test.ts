import { describe, expect, it } from 'vitest';
import { parseInPieces } from '../../src/importing/parsePieces.ts';

describe('parsing in pieces', () => {
  it('never changes text across small pieces', async () => {
    const text = 'a,"b\r\nc"\r\n1,2\r\n3,"x""y"';
    const result = await parseInPieces(text, ',', { chunkSize: 2, giveTurn: () => Promise.resolve() });
    expect(result).toEqual({
      rows: [['a', 'b\r\nc'], ['1', '2'], ['3', 'x"y']],
      tooMany: false,
      cancelled: false,
      notes: [],
    });
  });

  it('gives the browser a turn at least every 20 ms', async () => {
    let clock = 0;
    let turns = 0;
    const result = await parseInPieces('a,b\n1,2\n3,4\n', ',', {
      chunkSize: 3,
      now: () => { clock += 12; return clock; },
      giveTurn: () => { turns += 1; return Promise.resolve(); },
    });
    expect(result.rows).toEqual([['a', 'b'], ['1', '2'], ['3', '4']]);
    expect(turns).toBe(2);
  });

  it('does not need a turn when the work is quick', async () => {
    let turns = 0;
    const result = await parseInPieces('a,b\n1,2\n', ',', {
      chunkSize: 2,
      now: () => 5,
      giveTurn: () => { turns += 1; return Promise.resolve(); },
    });
    expect(result.rows).toEqual([['a', 'b'], ['1', '2']]);
    expect(turns).toBe(0);
  });

  it('refuses a file with too many rows', async () => {
    const result = await parseInPieces('a\nb\nc', ',', { maxRows: 2, giveTurn: () => Promise.resolve() });
    expect(result).toEqual({ rows: [], tooMany: true, cancelled: false, notes: [] });
  });

  it('allows exactly the row limit', async () => {
    const result = await parseInPieces('a\nb\nc', ',', { maxRows: 3, giveTurn: () => Promise.resolve() });
    expect(result.tooMany).toBe(false);
    expect(result.rows).toEqual([['a'], ['b'], ['c']]);
  });

  it('cancels when the work is no longer wanted', async () => {
    let wanted = 0;
    const result = await parseInPieces('aaa\nbbb\n', ',', {
      chunkSize: 3,
      stillWanted: () => { wanted += 1; return wanted === 1; },
      giveTurn: () => Promise.resolve(),
    });
    expect(result).toEqual({ rows: [], tooMany: false, cancelled: true, notes: [] });
  });

  it('says where a quotation mark is missing', async () => {
    const { rows, notes } = await parseInPieces('a,b\n1,"5 inch\n2,x\n', ',', { chunkSize: 3 });
    expect(rows).toHaveLength(2);
    expect(notes).toEqual([expect.stringContaining('begins in line 2')]);
  });

  it('reads empty text', async () => {
    expect(await parseInPieces('', ',')).toEqual({ rows: [], tooMany: false, cancelled: false, notes: [] });
  });
});
