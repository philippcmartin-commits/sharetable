import type { WorkspaceSummary } from '@toastable/shared';

/** Red would look like an alarm, and grey like something that is switched off. */
const HUES = ['teal', 'blue', 'purple', 'orange', 'green', 'pink', 'yellow', 'brown'] as const;
const known = new WeakMap<readonly WorkspaceSummary[], Map<string, string>>();

/**
 * A colour for each base, so that one finds it again at a glance. Within a workspace each has another one as long as there are enough. It comes from the ID,
 * and a later base never takes the one of an earlier base, so a new base changes no other.
 */
export function ownHues(workspaces: readonly WorkspaceSummary[] | null): ReadonlyMap<string, string> {
  if (!workspaces) return new Map();
  const before = known.get(workspaces);
  if (before) return before;
  const hues = new Map<string, string>();
  for (const { bases } of workspaces) bases.forEach(({ id }, index) => {
    // Of the eight before it, so that after them all are free again.
    const taken = new Set(bases.slice(index - (index % HUES.length), index).map((one) => hues.get(one.id)));
    const start = [...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7) % HUES.length;
    const order = [...HUES.slice(start), ...HUES.slice(0, start)];
    hues.set(id, order.find((hue) => !taken.has(hue)) ?? 'teal');
  });
  known.set(workspaces, hues);
  return hues;
}
