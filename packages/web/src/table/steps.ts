/** New values of one record by field ID, for undo or redo. */
export interface Write {
  id: string; fields: Record<string, unknown>;
  /** What is in these cells if nobody has changed them since. */ found: Record<string, unknown>;
  /** The record after that change. */ ifRevision: number;
}
export type Step = { kind: 'edit'; writes: readonly Write[] } | { kind: 'remove' | 'restore'; ids: readonly string[]; /** Missing: the table itself. Else records that were made in a linked one. */ tableId?: string };
/** Something that was done, and in this order what takes it back. */
export interface Entry { label: string; steps: readonly Step[]; /** Changes with the same one are undone together. It also tells two entries apart. */ part: symbol }

/** Only what is stored: names of people, options and linked records can change without anybody changing the cell. */
const stored = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.length > 0 ? value.map(stored) : null;
  if (typeof value === 'object' && value !== null && 'id' in value) return value.id;
  return value === undefined || value === '' || value === false ? null : value;
};
export const isSameValue = (one: unknown, other: unknown): boolean => JSON.stringify(stored(one)) === JSON.stringify(stored(other));
export const valuesOf = (all: Record<string, unknown>, fields: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.keys(fields).map((id) => [id, all[id] ?? null]));
export const isEmpty = (step: Step): boolean => (step.kind === 'edit' ? step.writes : step.ids).length === 0;
/** Records that this changes. One can count twice if its cells were changed at different times. */
export const countOf = (steps: readonly Step[]): number => steps.reduce((sum, step) => sum + (step.kind === 'edit' ? new Set(step.writes.map(({ id }) => id)).size : step.ids.length), 0);

/** Pieces that fit into one request each. No record comes twice in one, because the server refuses that. */
export function batchesOf<T>(all: readonly T[], size: number, idOf?: (one: T) => string): T[][] {
  const batches: T[][] = [];
  let ids = new Set<string>();
  for (const one of all) {
    const id = idOf?.(one);
    const last = batches.at(-1);
    if (!last || last.length >= size || (id !== undefined && ids.has(id))) { batches.push([one]); ids = new Set(); } else last.push(one);
    if (id !== undefined) ids.add(id);
  }
  return batches;
}

/**
 * After an own undo or redo. The server refuses to undo a cell that was changed since, and doesn't look at who did it. So the next entry for the same
 * cell has to know the new revision, but only if the cell has again what that entry left there. Otherwise somebody else was in between.
 */
export function handOn(entries: readonly Entry[], written: readonly Write[]): readonly Entry[] {
  const open = new Map(written.flatMap(({ id, fields, ifRevision }) => Object.entries(fields).map(([fieldId, value]) => [`${id} ${fieldId}`, { value, ifRevision }] as const)));
  if (open.size === 0) return entries;
  // The newest entry stands last. Further back they stay as they are: undoing the one before hands it on to them.
  return entries.toReversed().map((entry): Entry => {
    let isChanged = false;
    const steps = entry.steps.map((step): Step => {
      if (step.kind !== 'edit') return step;
      // At the end, so that records of one paste still fit into the same request.
      const rests: Write[] = [];
      const writes = step.writes.map((write): Write => {
        const mine = Object.keys(write.fields).flatMap((fieldId) => { const now = open.get(`${write.id} ${fieldId}`); return now ? [{ fieldId, now }] : []; });
        if (mine.length === 0) return write;
        for (const { fieldId } of mine) open.delete(`${write.id} ${fieldId}`);
        const again = mine.filter(({ fieldId, now }) => isSameValue(write.found[fieldId], now.value));
        if (again.length === 0) return write;
        isChanged = true;
        const pick = (all: Record<string, unknown>, isAgain: boolean) => Object.fromEntries(Object.entries(all).filter(([id]) => again.some(({ fieldId }) => fieldId === id) === isAgain));
        if (again.length < Object.keys(write.fields).length) rests.push({ ...write, fields: pick(write.fields, false), found: pick(write.found, false) });
        return { id: write.id, fields: pick(write.fields, true), found: pick(write.found, true), ifRevision: Math.max(...again.map(({ now }) => now.ifRevision)) };
      });
      return { kind: 'edit', writes: [...writes, ...rests] };
    });
    return isChanged ? { ...entry, steps } : entry;
  }).toReversed();
}
