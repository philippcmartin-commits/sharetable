/** Cells as text, the way spreadsheets put them on the clipboard: tabs between columns, a line per row, quotes around what has either in it. */
export function toTsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => row.map((cell) => (/["\t\n\r]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)).join('\t')).join('\n');
}
export function fromTsv(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '';
  let at = 0;
  const endCell = (): void => { rows.at(-1)?.push(cell); cell = ''; };
  while (at < text.length) {
    const char = text[at];
    // A quote only counts at the beginning, and only if there is one at the end: 5" is a size.
    if (char === '"' && cell === '' && (at === 0 || /[\t\n\r]/.test(text[at - 1] ?? ''))) {
      const quoted = /"((?:[^"]|"")*)"(?=[\t\n\r]|$)/y;
      quoted.lastIndex = at;
      const match = quoted.exec(text);
      if (match) { cell = (match[1] ?? '').replaceAll('""', '"'); at = quoted.lastIndex; continue; }
    }
    if (char === '\t') endCell();
    else if (char === '\n' || char === '\r') { endCell(); rows.push([]); if (char === '\r' && text[at + 1] === '\n') at += 1; } else cell += char;
    at += 1;
  }
  endCell();
  // Spreadsheets end with a line break that begins no row.
  const last = rows.at(-1);
  if (rows.length > 1 && last?.length === 1 && last[0] === '') rows.pop();
  return rows;
}
