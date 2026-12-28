/** How wide a text is in pixels. */
export type Width = (text: string) => number;
/** As much of a text as fits. Letters that belong together stay together. */
export function cut(text: string, room: number, width: Width): string {
  if (width(text) <= room) return text;
  const letters = Array.from(new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text.slice(0, 400)), ({ segment }) => segment);
  let [fits, tooMany] = [0, letters.length + 1];
  while (tooMany - fits > 1) {
    const middle = (fits + tooMany) >> 1;
    if (width(`${letters.slice(0, middle).join('').trimEnd()}…`) <= room) fits = middle; else tooMany = middle;
  }
  return fits === 0 ? '…' : `${letters.slice(0, fits).join('').trimEnd()}…`;
}
interface Label { index: number; text: string; /** Its middle. */ x: number }
const BETWEEN = 10;
/** The names below an axis: all of them if they fit, otherwise every second, every third and so on. At the edges they move in. */
export function labelsBelow(names: readonly string[], spots: readonly number[], { from, to }: { from: number; to: number }, width: Width, most: number): Label[] {
  const texts = names.map((name) => cut(name, Math.min(most, to - from), width));
  const labels = texts.map((text, index) => {
    const [half, spot] = [width(text) / 2, spots[index] ?? 0];
    return { index, text, half, x: Math.max(from + half, Math.min(to - half, spot)) };
  });
  for (let every = 1; every < labels.length; every += 1) {
    const chosen = labels.filter(({ index }) => index % every === 0);
    const isFree = chosen.every(({ x, half }, place) => { const before = chosen[place - 1]; return !before || x - half - BETWEEN >= before.x + before.half; });
    if (isFree) return chosen.map(({ index, text, x }) => ({ index, text, x }));
  }
  return labels.slice(0, 1).map(({ index, text, x }) => ({ index, text, x }));
}
/** Whether names at these heights would touch. Moved apart they would no longer stand at their line, so then there are none. */
export function areApart(heights: readonly number[], line: number): boolean {
  const sorted = [...heights].sort((a, b) => a - b);
  return sorted.every((height, index) => index === 0 || height - (sorted[index - 1] ?? 0) >= line);
}
