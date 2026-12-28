import { cut } from './position.ts';
import { show } from './show.ts';

/** A name that the script gave us, for the text of an error. */
export const known = (name: unknown): string => cut(show(name), 100);

/** Steps from one text to the other: a letter more, less or changed, or two that changed places. */
function distance(a: string, b: string): number {
  let before: number[] = [];
  let above = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (let row = 1; row <= a.length; row += 1) {
    const line = [row];
    for (let at = 1; at <= b.length; at += 1) {
      const swapped = row > 1 && at > 1 && a[row - 1] === b[at - 2] && a[row - 2] === b[at - 1] ? (before[at - 2] ?? 0) + 1 : Infinity;
      line.push(Math.min((line[at - 1] ?? 0) + 1, (above[at] ?? 0) + 1, (above[at - 1] ?? 0) + (a[row - 1] === b[at - 1] ? 0 : 1), swapped));
    }
    [before, above] = [above, line];
  }
  return above[b.length] ?? 0;
}
const plain = (text: string): string => text.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');

/** ` Did you mean "Name"?` with up to three names, best first, or nothing. */
export function similar(asked: string, names: readonly string[]): string {
  const wanted = plain(asked.slice(0, 100));
  if (wanted === '') return '';
  const near = names.flatMap((name) => {
    const other = plain(name.slice(0, 100));
    if (other === '') return [];
    const steps = distance(wanted, other);
    // One name inside the other is worth a hint, but less than a name with a wrong letter.
    if (other.includes(wanted) || wanted.includes(other)) return [{ name, far: Math.min(steps, 2) }];
    return steps <= Math.max(1, Math.floor(wanted.length / 3)) ? [{ name, far: steps }] : [];
  }).sort((a, b) => a.far - b.far).slice(0, 3);
  return near.length > 0 ? ` Did you mean ${near.map(({ name }) => `"${cut(name, 100)}"`).join(' or ')}?` : '';
}

/** What can be asked for by name, by ID or with the object itself. The ID goes first, then the first of that name. */
export class Directory<T extends { id: string; name: string }> {
  readonly #byId = new Map<string, T>();
  readonly #byName = new Map<string, T>();
  constructor(items: readonly T[]) {
    for (const item of items) {
      this.#byId.set(item.id, item);
      if (!this.#byName.has(item.name)) this.#byName.set(item.name, item);
    }
  }
  find(asked: unknown): T | undefined {
    if (typeof asked === 'string') return this.#byId.get(asked) ?? this.#byName.get(asked);
    if (typeof asked !== 'object' || asked === null) return undefined;
    const { id } = asked as { id?: unknown };
    return typeof id === 'string' ? this.#byId.get(id) : undefined;
  }
  /** `where` begins the sentence: 'The table "Tasks" has no field'. */
  get(asked: unknown, where: string): T {
    const found = this.find(asked);
    if (found) return found;
    const name = typeof asked === 'object' && asked !== null && 'name' in asked ? asked.name : asked;
    throw new Error(`${where} "${known(name)}".${typeof name === 'string' ? similar(name, [...this.#byName.keys()]) : ''}`);
  }
}
