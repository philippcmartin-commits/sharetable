/**
 * The fields of an open record as they stand beside each other. `all` are those on the screen, in their order; whatever `rows` doesn't name follows, each in a row
 * of its own. A row closes up where a field isn't there: deleted, out of sight, or hidden by a condition for this record.
 */
export function inRows<T extends { id: string }>(all: readonly T[], rows: readonly (readonly string[])[] = []): T[][] {
  const left = new Map(all.map((one) => [one.id, one]));
  const named = rows.map((row) => row.flatMap((id) => { const one = left.get(id); left.delete(id); return one ? [one] : []; })).filter((row) => row.length > 0);
  return [...named, ...[...left.values()].map((one) => [one])];
}
