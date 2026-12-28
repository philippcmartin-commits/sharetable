/** Quotation marks that can't be right. Lines are counted from 1 as an editor shows them, and each is the one in which the cell begins. */
export interface QuoteTrouble {
  /** The text ends inside this cell. */ unclosed: number | null;
  /** Cells with text directly after a closing mark, and the first of them. */ stray: { line: number; count: number } | null;
}
/** What Excel writes into the first line, so that it opens the file with this separator. */
const TOLD = /^sep=(.?)$/i;

/**
 * Splits CSV text into rows of values, one piece at a time. Quoted values keep separators and line breaks,
 * and two quotes inside them stand for one. Empty lines are skipped, and a first line like "sep=;". Nothing is trimmed or changed.
 */
export class CsvParser {
  readonly #separator: string;
  #field = '';
  #row: string[] = [];
  #rowHasContent = false;
  #atFieldStart = true;
  #inQuotes = false;
  #pendingQuote = false;
  #afterCR = false;
  #isFirst = true;
  #line = 1;
  /** The last sign inside quotes was a CR, so a LF after it is no line of its own. */ #quotedCR = false;
  /** Of the quoted cell. */ #began = 1;
  #isAfterQuotes = false;
  #unclosed: number | null = null;
  #stray: QuoteTrouble['stray'] = null;

  constructor(separator: string) {
    this.#separator = separator;
  }

  /** How large the unfinished row is. For whoever reads a file that nobody has checked: a quote that is never closed takes in all the rest. */
  get open(): { characters: number; values: number; line: number } { return { characters: this.#field.length, values: this.#row.length, line: this.#inQuotes ? this.#began : this.#line }; }
  /** So far. Whether something is unclosed is only known after the end. */
  get trouble(): QuoteTrouble { return { unclosed: this.#unclosed, stray: this.#stray }; }

  /** Rows completed by this piece. A row may be split over two pieces. */
  write(chunk: string): string[][] {
    const rows: string[][] = [];
    let at = 0;
    if (this.#afterCR && chunk !== '') {
      this.#afterCR = false;
      if (chunk[0] === '\n') at = 1;
    }
    while (at < chunk.length) at = this.#inQuotes ? this.#quoted(chunk, at) : this.#plain(chunk, at, rows);
    return rows;
  }

  /** The last row, when the text does not end with a line break. */
  end(): string[][] {
    const rows: string[][] = [];
    if (this.#pendingQuote) {
      this.#pendingQuote = false;
      this.#inQuotes = false;
    }
    if (this.#inQuotes) this.#unclosed = this.#began;
    if (this.#rowHasContent || this.#row.length > 0 || this.#field !== '') {
      this.#row.push(this.#field);
      this.#finish(rows);
    }
    this.#field = '';
    this.#row = [];
    this.#rowHasContent = false;
    this.#atFieldStart = true;
    this.#inQuotes = false;
    this.#pendingQuote = false;
    this.#afterCR = false;
    return rows;
  }

  /** Both take what they can in one go and return where to go on. */
  #quoted(chunk: string, at: number): number {
    if (this.#pendingQuote) {
      this.#pendingQuote = false;
      if (chunk[at] !== '"') { this.#inQuotes = false; this.#isAfterQuotes = true; return at; }
      this.#field += '"';
      return at + 1;
    }
    const end = chunk.indexOf('"', at);
    const part = chunk.slice(at, end < 0 ? undefined : end);
    this.#field += part;
    this.#countLines(part);
    if (end < 0) return chunk.length;
    this.#pendingQuote = true;
    return end + 1;
  }
  #plain(chunk: string, at: number, rows: string[][]): number {
    const char = chunk[at];
    if (char === '"' && this.#atFieldStart) {
      this.#inQuotes = true;
      this.#atFieldStart = false;
      this.#rowHasContent = true;
      this.#began = this.#line;
      this.#quotedCR = false;
      return at + 1;
    }
    if (char === this.#separator) {
      this.#endField();
      this.#rowHasContent = true;
      return at + 1;
    }
    if (char === '\r' || char === '\n') {
      this.#endField();
      if (this.#rowHasContent) this.#finish(rows);
      this.#row = [];
      this.#rowHasContent = false;
      this.#line += 1;
      if (char === '\n') return at + 1;
      this.#afterCR = at + 1 === chunk.length;
      return chunk[at + 1] === '\n' ? at + 2 : at + 1;
    }
    let end = at + 1;
    while (end < chunk.length && chunk[end] !== this.#separator && chunk[end] !== '\r' && chunk[end] !== '\n') end += 1;
    const part = chunk.slice(at, end);
    this.#field += part;
    this.#atFieldStart = false;
    this.#rowHasContent = true;
    if (this.#isAfterQuotes && part.trim() !== '') {
      this.#isAfterQuotes = false;
      this.#stray = { line: this.#stray?.line ?? this.#began, count: (this.#stray?.count ?? 0) + 1 };
    }
    return end;
  }
  #countLines(part: string): void {
    for (let at = 0; at < part.length; at += 1) {
      const code = part.charCodeAt(at);
      if (code === 13 || (code === 10 && !this.#quotedCR)) this.#line += 1;
      this.#quotedCR = code === 13;
    }
  }
  #finish(rows: string[][]): void {
    if (!this.#isFirst || !TOLD.test(this.#row.join(this.#separator))) rows.push(this.#row);
    this.#isFirst = false;
  }
  #endField(): void {
    this.#row.push(this.#field);
    this.#field = '';
    this.#atFieldStart = true;
    this.#isAfterQuotes = false;
  }
}

/** The whole CSV text as rows. `separator` is one character. */
export function parseCsv(text: string, separator = ','): string[][] {
  const parser = new CsvParser(separator);
  const rows = parser.write(text);
  const last = parser.end();
  for (const row of last) rows.push(row);
  return rows;
}
