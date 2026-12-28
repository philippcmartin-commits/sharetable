import { CsvParser, quoteNotes, spoken } from '@sharetable/shared';

export const MAX_ROWS = 200_000;

interface PieceOptions {
  maxRows?: number;
  chunkSize?: number;
  stillWanted?: () => boolean;
  now?: () => number;
  giveTurn?: () => Promise<void>;
}

interface PieceResult {
  rows: string[][];
  tooMany: boolean;
  cancelled: boolean;
  /** What is wrong with the quotation marks, in sentences. */ notes: string[];
}

const NOTHING: PieceResult = { rows: [], tooMany: false, cancelled: false, notes: [] };
const give = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

/** Parses a large text in pieces, giving the browser a turn every 20 ms of work. */
export async function parseInPieces(text: string, separator: string, options: PieceOptions = {}): Promise<PieceResult> {
  const maxRows = options.maxRows ?? MAX_ROWS;
  const chunkSize = options.chunkSize ?? 16_384;
  const stillWanted = options.stillWanted ?? (() => true);
  const now = options.now ?? (() => performance.now());
  const giveTurn = options.giveTurn ?? give;
  const parser = new CsvParser(separator);
  const rows: string[][] = [];
  let last = now();
  const add = (next: string[][]): boolean => {
    if (rows.length + next.length > maxRows) return false;
    for (const row of next) rows.push(row);
    return true;
  };
  for (let at = 0; at < text.length; at += chunkSize) {
    if (!stillWanted()) return { ...NOTHING, cancelled: true };
    if (!add(parser.write(text.slice(at, at + chunkSize)))) return { ...NOTHING, tooMany: true };
    if (now() - last >= 20) {
      await giveTurn();
      last = now();
      if (!stillWanted()) return { ...NOTHING, cancelled: true };
    }
  }
  if (!stillWanted()) return { ...NOTHING, cancelled: true };
  if (!add(parser.end())) return { ...NOTHING, tooMany: true };
  return { ...NOTHING, rows, notes: quoteNotes(parser.trouble).map((note) => spoken(note)) };
}
