/**
 * Puts entries the person doesn't know about back into the list they saved: each one behind the entry it followed before.
 * Used for links to hidden records and to records in the trash.
 */
export function keepUnseen<T>(before: readonly T[], saved: readonly T[], unseen: (item: T) => boolean): T[] {
  const stays = new Set(saved);
  const behind = new Map<T | null, T[]>();
  let anchor: T | null = null;
  for (const item of before) {
    if (stays.has(item)) anchor = item;
    else if (unseen(item)) {
      const list = behind.get(anchor);
      if (list) list.push(item);
      else behind.set(anchor, [item]);
    }
  }
  return [...(behind.get(null) ?? []), ...saved.flatMap((item) => [item, ...(behind.get(item) ?? [])])];
}
