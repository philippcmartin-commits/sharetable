/*
 * Reads answers whose form nobody promises. What isn't there, or is something else, is undefined; nothing here throws. Only own properties count,
 * so a name like "__proto__" or "constructor" in an answer is a name like any other.
 */
type Loose = Readonly<Record<string, unknown>>;
export const isLoose = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value);
export function at(value: unknown, ...path: readonly string[]): unknown {
  let found = value;
  for (const key of path) { if (!isLoose(found) || !Object.hasOwn(found, key)) return undefined; found = found[key]; }
  return found;
}
export const textAt = (value: unknown, ...path: readonly string[]): string | undefined => { const found = at(value, ...path); return typeof found === 'string' ? found : undefined; };
export const numberAt = (value: unknown, ...path: readonly string[]): number | undefined => { const found = at(value, ...path); return typeof found === 'number' && Number.isFinite(found) ? found : undefined; };
export const listAt = (value: unknown, ...path: readonly string[]): readonly unknown[] => { const found = at(value, ...path); return Array.isArray(found) ? found : []; };
export const isTrueAt = (value: unknown, ...path: readonly string[]): boolean => at(value, ...path) === true;
