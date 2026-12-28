import type { Width } from './shape/labels.ts';

/** The small letters of a chart, as this browser draws them. */
interface Letters { /** Height of a line in pixels. */ line: number; width: Width }
let kept: { font: string; letters: Letters } | null = null;
/** People can choose larger letters in their browser, so the size is looked up each time. */
export function smallLetters(): Letters {
  const [root, body] = [getComputedStyle(document.documentElement), getComputedStyle(document.body)];
  const size = Number.parseFloat(root.fontSize) * 0.75;
  const font = `${size}px ${body.fontFamily}`; // no text
  if (kept?.font === font) return kept.letters;
  const context = document.createElement('canvas').getContext('2d');
  if (context) context.font = font;
  const known = new Map<string, number>();
  const width = (text: string): number => {
    const old = known.get(text);
    if (old !== undefined) return old;
    // A little more, because figures of the same width are wider than those in a text.
    const found = Math.ceil((context?.measureText(text).width ?? text.length * size * 0.6) * 1.03);
    if (known.size > 5000) known.clear();
    known.set(text, found);
    return found;
  };
  kept = { font, letters: { line: Math.ceil(size * 1.35), width } };
  return kept.letters;
}
