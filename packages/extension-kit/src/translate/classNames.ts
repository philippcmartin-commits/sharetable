/** A class of Tailwind begins with one of these: `flex`, `-mt-2`, `[&>p]:mt-2`, `!p-0`, `*:p-2`, `@lg:p-2`. */
const FIRST = /[a-z@!*[-]/;
const USUAL = /[A-Za-z0-9_\-:/.%@!*#&]/;
const CLOSES: Record<string, string> = { '[': ']', '(': ')' };
/** Longer ones exist, but whoever writes one can put it into a style sheet. Because of it the time stays in proportion to the text. */
const LONGEST = 300;
const DEEPEST = 6;
const MOST = 50_000;

/** How far it goes from here on. Between brackets everything but a space is allowed. */
function endOf(text: string, start: number): number {
  const open: string[] = [];
  let at = start;
  for (const last = Math.min(text.length, start + LONGEST); at < last; at += 1) {
    const sign = text.charAt(at);
    if (/\s/.test(sign)) break;
    if (sign === open.at(-1)) open.pop();
    else if (CLOSES[sign] !== undefined) { if (open.push(CLOSES[sign]) > DEEPEST) return start; }
    else if (open.length === 0 && !USUAL.test(sign)) break;
  }
  return open.length === 0 ? at : start;
}

/** Everything in the code that could be a class. Too much is no harm: Tailwind makes styles only for what it knows. */
export function classNamesIn(texts: readonly string[]): string[] {
  const found = new Set<string>();
  for (const text of texts) {
    for (let at = 0; at < text.length && found.size < MOST; at += 1) {
      // In the middle of a word nothing begins.
      if (!FIRST.test(text.charAt(at)) || (at > 0 && /[A-Za-z0-9_\-:/]/.test(text.charAt(at - 1)))) continue;
      const end = endOf(text, at);
      if (end <= at) continue;
      // At the end of a sentence or an object: `flex.` and `flex:`.
      const name = text.slice(at, end).replace(/[.:]+$/, '');
      if (name !== '') found.add(name);
      // What stands in brackets can be a list of classes in the code: `['flex', 'p-2']`.
      if (!text.startsWith('[', at)) at = end - 1;
    }
  }
  return [...found];
}
