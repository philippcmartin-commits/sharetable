import { cutShort } from '@toastable/shared';
import type { FilterGroup, FormChoices, Id, StoredRecord } from '@toastable/shared';
import { compileFilter } from '../filter/compile.ts';
import type { Gate } from '../gate.ts';
import { nameOf } from '../memory/names.ts';
import type { LinkField } from '../memory/schema.ts';
import type { Reading } from '../memory/stage.ts';
import type { Breaks } from '../query/turns.ts';
import { Sight, freeIn } from '../records/sight.ts';

export const MOST_CHOICES = 20;
/** Letters. It is a hint, not a place to read. */
const MOST_BESIDE = 100;
/** Which records a link field of a form takes, at this moment. */
export interface Offer { tableId: Id<'table'>; takes(record: StoredRecord): boolean; /** Tells apart what has the same name. */ beside?: ((record: StoredRecord) => string) | null }

/** `filter` null: every record that the person sees. `gate` null: a stranger, for whom only the filter counts. */
export function offerOf(stage: Reading, field: LinkField, filter: FilterGroup | null, gate: Gate | null): Offer {
  const { tableId } = field.options;
  const fits = filter ? compileFilter(filter, { ...stage.context, userId: null, usersInMyGroups: new Set(), nowMs: stage.nowMs, guards: true }) : () => true;
  const sight = gate && new Sight(stage, gate);
  // Choosing a record that is linked elsewhere, where the other side takes one only, would take that link away from there.
  const isFree = freeIn(stage.schema, field);
  // To choose among records without names would be guessing, and a search would find out the names.
  if (sight && !sight.linkNames(tableId)) return { tableId, takes: () => false };
  return { tableId, takes: (record) => record.tableId === tableId && isFree(record) && fits(record) && (!sight || sight.link(record)) };
}

export function hasChoices(stage: Reading, offer: Offer): boolean {
  for (const record of stage.records(offer.tableId)) if (offer.takes(record)) return true;
  return false;
}
export const isOffered = (stage: Reading, offer: Offer, id: string): boolean => {
  const record = stage.record(offer.tableId, id as Id<'record'>);
  return record !== undefined && offer.takes(record);
};

/** By name, those that start with the text first. With breaks, because strangers can ask this too: what `stage` holds must not be let go before the end. */
export async function searchOffer(stage: Reading, offer: Offer, search: string, turns: Breaks): Promise<FormChoices> {
  const wanted = search.toLowerCase();
  // Only the best are kept while going through, because sorting a large table would hold everybody up.
  const best: Found[] = [];
  let count = 0;
  for (const record of stage.records(offer.tableId)) {
    if (turns.due()) await turns.next();
    // First, so that the names of other records take no time.
    if (!offer.takes(record)) continue;
    const name = nameOf(stage, record);
    const at = name.toLowerCase().indexOf(wanted);
    if (at < 0) continue;
    count += 1;
    const one = { id: record.id, name, isStart: at === 0 };
    const last = best.at(-1);
    if (best.length === MOST_CHOICES && last && compared(last, one) < 0) continue;
    const place = best.findIndex((other) => compared(one, other) < 0);
    best.splice(place < 0 ? best.length : place, 0, one);
    if (best.length > MOST_CHOICES) best.pop();
  }
  const besideOf = (id: Id<'record'>): string => { const record = stage.record(offer.tableId, id); return (record && offer.beside?.(record)) ?? ''; };
  return { choices: best.map(({ id, name }) => { const beside = besideOf(id); return { id, name, ...(beside === '' ? {} : { beside: cutShort(beside, MOST_BESIDE) }) }; }), more: count > MOST_CHOICES };
}
interface Found { id: Id<'record'>; name: string; isStart: boolean }
const { compare } = new Intl.Collator();
const compared = (a: Found, b: Found): number => Number(b.isStart) - Number(a.isStart) || compare(a.name, b.name) || (a.id < b.id ? -1 : 1);
