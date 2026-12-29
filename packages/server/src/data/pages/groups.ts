import { t, zoneOf } from '@toastable/shared';
import type { ChartGroup, Field, StoredCell } from '@toastable/shared';
import { dayFinder, firstDayOf } from '../../time/intervals.ts';
import type { Interval } from '../../time/intervals.ts';
import { behaviourOf, itemsOf, lookOf, shownField } from '../cells/context.ts';
import type { CellContext } from '../cells/context.ts';
import { compareKeys, sortKey } from '../cells/compare.ts';
import { cellText } from '../cells/text.ts';
import type { Tally } from './tally.ts';
import type { Measure } from './fits.ts';

type Item = string | number | boolean;
/** Long texts begin alike or they don't: nobody reads more of a name than this. */
const LONGEST = 200;

/** The groups a cell is in. Several values: one group for each. None: the empty group, `null`. */
export function groupsOf(field: Field, context: CellContext, interval: Interval | null): (cell: StoredCell) => ReadonlySet<Item | null> {
  const behaviour = behaviourOf(field, context);
  const dayIn = dayFinder(zoneOf(shownField(field, context) ?? field, context));
  const starts = new Map<string, string>();
  const startOf = (day: string): string => {
    let start = starts.get(day);
    // A formula can calculate a day that no calendar has. It stays as it is.
    if (start === undefined) { try { start = firstDayOf(day, interval ?? 'day'); } catch { start = day; } starts.set(day, start); }
    return start;
  };
  const keyOf = (item: Item): Item => {
    if (behaviour === 'dateTime') { const at = Date.parse(String(item)); return Number.isNaN(at) ? String(item) : startOf(dayIn(at)); }
    if (behaviour === 'date') return startOf(String(item));
    return typeof item === 'string' ? item.slice(0, LONGEST) : item;
  };
  return (cell) => {
    const items = itemsOf(field, cell);
    if (items.length === 0) return new Set([behaviour === 'checkbox' && field.type !== 'lookup' ? false : null]);
    return items.length === 1 ? new Set([keyOf(items[0] as Item)]) : new Set(items.map(keyOf));
  };
}

interface Axis { groups: ChartGroup[]; /** For each group, whose tallies belong to it: one key, or many for the rest. */ keys: (Item | null)[][] }
/** The groups of one direction of a chart in their order, with the empty one behind the others and the rest at the very end. */
export function axisOf(field: Field, context: CellContext, found: ReadonlyMap<Item | null, Tally>, { most, order, measure }: { most: number; order: 'group' | 'largest'; measure: Measure }): Axis {
  const behaviour = behaviourOf(field, context);
  const isTime = behaviour === 'date' || behaviour === 'dateTime';
  const shown = lookOf(field, context) ?? field;
  const plain = shownField(field, context);
  const colors = new Map(plain?.type === 'singleSelect' || plain?.type === 'multiSelect' ? plain.options.options.map((option) => [option.id as Item, option.color]) : []);
  const nameOf = (key: Item): string => (isTime ? String(key) : behaviour === 'checkbox' ? (key ? t('Checked') : t('Not checked')) : cellText(shown, key, context));
  const describe = (key: Item | null): ChartGroup => (key === null ? { key, name: '', color: null } : { key, name: nameOf(key), color: colors.get(key) ?? null });

  const keyFor = sortKey(plain ?? field, context);
  const size = (key: Item | null): number => found.get(key)?.value(measure.how) ?? -Infinity;
  const all = [...found.keys()].filter((key) => key !== null).map((key) => ({ key, place: behaviour === 'checkbox' ? Number(key) : keyFor(key), size: size(key) }))
    .sort((a, b) => compareKeys(a.place, b.place) || (String(a.key) < String(b.key) ? -1 : 1));
  const bySize = (one: { size: number }, other: { size: number }): number => (one.size === other.size ? 0 : other.size - one.size);
  let kept = all.map(({ key }) => key as Item | null);
  if (order === 'largest') kept = all.toSorted(bySize).map(({ key }) => key);
  if (found.has(null)) kept.push(null);
  let rest: (Item | null)[] = [];
  if (kept.length > most) {
    // In time a hole between two months would be a lie, so there the oldest go. Everywhere else the smallest.
    const strongest = isTime ? all.toReversed() : all.toSorted(bySize);
    const stays = new Set<Item | null>(strongest.slice(0, most - (found.has(null) ? 2 : 1)).map(({ key }) => key));
    if (found.has(null)) stays.add(null);
    rest = kept.filter((key) => !stays.has(key));
    kept = kept.filter((key) => stays.has(key));
  }
  return {
    groups: [...kept.map(describe), ...(rest.length > 0 ? [{ key: null, name: '', color: null, isRest: true as const }] : [])],
    keys: [...kept.map((key) => [key]), ...(rest.length > 0 ? [rest] : [])],
  };
}
