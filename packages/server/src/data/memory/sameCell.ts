/** Cells are plain JSON values. A missing one counts as null. The order of a list matters, the order of keys doesn't. */
export function sameCell(a: unknown, b: unknown): boolean {
  if (a === b || (a ?? null) === (b ?? null)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => sameCell(item, b[index]));
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => sameCell((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}
