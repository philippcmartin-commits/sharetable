/** A text to look for, and what stands in its place. */
interface Hidden { form: string; label: string }
/** Those that begin alike and are equally long, by the number of the whole. So one step tells whether any of them is there, however many they are. */
interface SameLength { length: number; byHash: Map<number, Hidden[]> }

/** Enough to tell almost all places apart. No secret is shorter. */
const HEAD = 8;
/** Comparisons for one script, all its texts together, if a secret could begin at every place. Only many secrets that begin alike and differ in length need more, and then nobody else would get a turn for longer than half a second. */
const MOST_CHECKS = 25_000_000;
const SHORT = 64;
const TOO_MUCH = '[left out: this script writes more than its secrets can be looked for in]';
/** Odd, and another one each time, so nobody can prepare texts that look alike. */
const BASE = (Math.floor(Math.random() * 2 ** 31) | 1) >>> 0;

/** For each place the sum over everything before it. With it, any part of the text is compared in one step, however long it is. */
function sumsOf(text: string, into = new Uint32Array(text.length + 1)): Uint32Array {
  let sum = 0;
  for (let at = 0; at < text.length; at += 1) { sum = (Math.imul(sum, BASE) + text.charCodeAt(at) + 1) >>> 0; into[at + 1] = sum; }
  return into;
}

/**
 * Finds many texts in one pass. The time doesn't depend on what they look like: with the search of the language, a secret like "aaa…b" in a text
 * of many "a" would keep the whole server busy for seconds.
 */
export class Search {
  readonly #byHead = new Map<number, SameLength[]>();
  /** Says of most places that nothing begins there, without asking the map. */ readonly #mayBegin = new Uint8Array(1 << 16);
  readonly #head: number; /** The most lengths among those that begin alike. */ readonly #alike: number;
  /** For each length its power of the base. */ readonly #powers: Uint32Array;
  #sums = new Uint32Array(1024);
  #checks = 0;
  constructor(hidden: readonly Hidden[]) {
    this.#head = Math.min(HEAD, ...hidden.map(({ form }) => form.length));
    const longest = Math.max(0, ...hidden.map(({ form }) => form.length));
    this.#powers = new Uint32Array(longest + 1);
    this.#powers[0] = 1;
    for (let at = 1; at <= longest; at += 1) this.#powers[at] = Math.imul(this.#powers[at - 1] ?? 0, BASE);
    for (const one of hidden) {
      const sums = sumsOf(one.form);
      const head = sums[this.#head] ?? 0;
      this.#mayBegin[head >>> 16] = 1;
      const alike = this.#byHead.get(head) ?? [];
      const group = alike.find(({ length }) => length === one.form.length) ?? { length: one.form.length, byHash: new Map<number, Hidden[]>() };
      if (group.byHash.size === 0) alike.push(group);
      const hash = sums[one.form.length] ?? 0;
      group.byHash.set(hash, [...group.byHash.get(hash) ?? [], one]);
      this.#byHead.set(head, alike);
    }
    this.#alike = Math.max(0, ...[...this.#byHead.values()].map((alike) => alike.length));
  }

  /** It was too much, and what came since then was left out. */ get gaveUp(): boolean { return this.#checks > MOST_CHECKS; }

  /** Only whole ones. Nothing in the answer may depend on how much of a secret stands in a text. */
  replace(text: string): string {
    const [head, powers] = [this.#head, this.#powers];
    if (this.#byHead.size === 0 || text.length < head) return text;
    // Counted by the length alone. Counting what was really compared would tell whoever writes the text how some secret begins.
    this.#checks += text.length * this.#alike;
    if (this.gaveUp) return TOO_MUCH;
    if (this.#sums.length <= text.length) this.#sums = new Uint32Array(text.length * 2);
    const sums = sumsOf(text, this.#sums);
    const part = (from: number, to: number): number => ((sums[to] ?? 0) - Math.imul(sums[from] ?? 0, powers[to - from] ?? 0)) >>> 0;
    const headPower = powers[head] ?? 0;
    const pieces: string[] = [];
    // What is hidden now lies between these two. One that begins in it and ends later makes it longer.
    let [start, end, labels, shown] = [-1, -1, [] as string[], 0];
    const close = (): void => { pieces.push(text.slice(shown, start), labels.join('')); shown = end; start = -1; };
    for (let at = 0; at + head <= text.length; at += 1) {
      if (start >= 0 && at >= end) close();
      const sum = ((sums[at + head] ?? 0) - Math.imul(sums[at] ?? 0, headPower)) >>> 0;
      if (this.#mayBegin[sum >>> 16] === 0) continue;
      const known = this.#byHead.get(sum);
      if (!known) continue;
      let [furthest, label] = [end, ''];
      for (const { length, byHash } of known) {
        const whole = at + length;
        if (whole > text.length || whole <= furthest) continue;
        // A short one is compared letter by letter as well. For a long one that would take too long, and its two numbers are enough.
        const found = byHash.get(part(at, whole))?.find(({ form }) => length > SHORT || text.startsWith(form, at));
        if (found) [furthest, label] = [whole, found.label];
      }
      if (label === '') continue;
      if (start < 0) [start, labels] = [at, []];
      if (labels.at(-1) !== label) labels.push(label);
      end = furthest;
    }
    if (start >= 0) close();
    return pieces.length === 0 ? text : pieces.join('') + text.slice(shown);
  }
}
