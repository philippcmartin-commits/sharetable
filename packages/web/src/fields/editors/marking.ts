export type Mark = 'bold' | 'italic' | 'link' | 'heading' | 'list' | 'ticks';
interface Marked { text: string; from: number; to: number }
const AROUND: Readonly<Partial<Record<Mark, readonly [string, string]>>> = { bold: ['**', '**'], italic: ['*', '*'], link: ['[', '](https://)'] };
const BEFORE: Readonly<Partial<Record<Mark, string>>> = { heading: '# ', list: '- ', ticks: '- [ ] ' };

/** Puts a mark around the chosen part, or in front of its lines. The same mark once more takes it away. */
export function marked({ text, from, to }: Marked, mark: Mark): Marked {
  const around = AROUND[mark];
  if (around) {
    const [open, end] = around;
    const isMarked = text.slice(from - open.length, from) === open && text.slice(to, to + end.length) === end;
    if (isMarked) return { text: text.slice(0, from - open.length) + text.slice(from, to) + text.slice(to + end.length), from: from - open.length, to: to - open.length };
    return { text: text.slice(0, from) + open + text.slice(from, to) + end + text.slice(to), from: from + open.length, to: to + open.length };
  }
  const start = text.lastIndexOf('\n', from - 1) + 1;
  const sign = BEFORE[mark] ?? '';
  const lines = text.slice(start, to).split('\n');
  const isMarked = lines.every((line) => line.startsWith(sign));
  const changed = lines.map((line) => (isMarked ? line.slice(sign.length) : sign + line)).join('\n');
  const by = isMarked ? -sign.length : sign.length;
  return { text: text.slice(0, start) + changed + text.slice(to), from: Math.max(start, from + by), to: start + changed.length };
}
