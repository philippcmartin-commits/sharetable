import { fieldsInFilter } from '@sharetable/shared';
import type { ApiRecord, Door, Field, Id, LiveDoor, LiveMessage, StoredRecord, TableAccess } from '@sharetable/shared';
import type { Gate } from '../data/gate.ts';
import { Before } from '../data/memory/before.ts';
import type { Linking } from '../data/memory/stage.ts';
import { apiRecord } from '../data/query/answer.ts';
import { commentCounts } from '../data/query/commentCounts.ts';
import { Eyes } from '../data/query/eyes.ts';
import { readableFields } from '../data/query/fieldNames.ts';
import type { Turns } from '../data/query/turns.ts';
import type { LiveBudget } from './budget.ts';
import type { Changes } from './feed.ts';
import type { LiveOptions } from './limits.ts';
import { recordsShowing } from './showing.ts';

type RecordId = Id<'record'>;
/** A message before it gets its time. */
export type News = LiveMessage extends infer M ? (M extends LiveMessage ? Omit<M, 'readAt'> : never) : never;
export interface Delivery { userId: Id<'user'>; budget: LiveBudget; limits: Pick<LiveOptions, 'changedAtOnce' | 'comparedAtOnce' | 'messageLength'>; /** Asked now and then for a break. */ turns: Turns | null }
/** What is found out about one table. Nothing of it counts before `Part.told`. */
export interface Found { tableId: Id<'table'>; changed: ApiRecord[]; /** Too much, or something the page only shows as a number or in its order: fetch it again. */ mustFetch: boolean; named: Map<RecordId, boolean> }
interface Look { now: Eyes; before: Eyes; saved: Changes['before']; showing: ReadonlySet<RecordId>; /** Look different in fields that the page uses without showing them. */ unseen: ReadonlySet<RecordId> }

/** The tables that one connection watches through one door: the base, or one page. What is known about records here counts for this door only. */
export class Part {
  readonly door: Door;
  /** As the client names it. Missing: the base. */ readonly name: LiveDoor | undefined;
  /** For its messages. */ readonly #onPage: { door?: LiveDoor };
  /** Per table the named records that the person could see at that time, and whether they still do. "gone" is only said about these. */
  readonly #tables = new Map<Id<'table'>, Map<RecordId, boolean>>();
  constructor(door: LiveDoor | undefined) {
    this.door = doorFrom(door);
    this.name = door;
    this.#onPage = door ? { door } : {};
  }
  get tableIds(): Iterable<Id<'table'>> { return this.#tables.keys(); }

  /** Answers with those that can't be seen. All of them alike, so the answer doesn't tell a hidden record from one that never was. */
  add(tableId: Id<'table'>, records: readonly RecordId[], eyes: Eyes | null): News[] {
    const named = this.#tables.get(tableId) ?? new Map<RecordId, boolean>();
    this.#tables.set(tableId, named);
    const gone = new Set<RecordId>();
    for (const id of records) if (eyes && isVisible(eyes, tableId, id)) named.set(id, true); else gone.add(id);
    return gone.size > 0 ? [{ type: 'records', tableId, ...this.#onPage, changed: [], gone: [...gone] }] : [];
  }

  /** After something for which the client fetches everything again. */
  lookAgain(stage: Linking | null, gate: Gate): void {
    const eyes = stage && new Eyes(stage, gate);
    for (const [tableId, named] of this.#tables) for (const id of named.keys()) named.set(id, eyes !== null && isVisible(eyes, tableId, id));
  }

  /** Works out what changed for this person. May take breaks, so the caller has to look afterwards whether it still holds, and only then takes it to `told`. */
  async compare(stage: Linking, changes: Changes, gate: Gate, delivery: Delivery): Promise<Found[]> {
    const now = new Eyes(stage, gate);
    const before = new Eyes(new Before(stage, changes.before), gate);
    const columns = new Map<Id<'table'>, Field[]>();
    const usedUnseen: Field[] = [];
    for (const tableId of this.#tables.keys()) {
      const table = stage.schema.tables.get(tableId);
      if (!table || !now.access(tableId).permissions.has('record.read')) continue;
      columns.set(tableId, readableFields(table, now.access(tableId)));
      usedUnseen.push(...unseenFields(table.fields, now.access(tableId)));
    }
    const allShowing = recordsShowing(stage, changes, { now, before }, [...columns.values()].flat());
    const allUnseen = usedUnseen.length > 0 ? recordsShowing(stage, changes, { now, before }, usedUnseen) : new Map<Id<'table'>, Set<RecordId>>();
    const found: Found[] = [];
    for (const [tableId, fields] of columns) {
      const showing = allShowing.get(tableId) ?? new Set();
      const unseen = allUnseen.get(tableId) ?? new Set();
      const candidates = new Set([...changes.touched.get(tableId) ?? [], ...showing, ...unseen]);
      if (candidates.size > 0) found.push(await this.#compareTable(tableId, fields, candidates, { now, before, saved: changes.before, showing, unseen }, delivery));
    }
    return found;
  }
  async #compareTable(tableId: Id<'table'>, fields: readonly Field[], candidates: ReadonlySet<RecordId>, { now, before, saved, showing, unseen }: Look, { limits, turns }: Delivery): Promise<Found> {
    const known = this.#tables.get(tableId);
    const { recordFilters, doorFilter } = now.access(tableId);
    const seesAll = recordFilters === null && doorFilter === null;
    const read = (eyes: Eyes, record: StoredRecord): ApiRecord => apiRecord(eyes, record, fields, false);
    const found: Found = { tableId, changed: [], mustFetch: false, named: new Map() };
    let compared = 0;
    for (const id of candidates) {
      if (turns?.due()) await turns.next();
      const isSaved = saved.has(id);
      // Only another name of a linked record. Without rules it can't come or go, and this person sees the same name as before.
      if (!isSaved && seesAll && !showing.has(id) && !unseen.has(id)) continue;
      const record = now.stage.record(tableId, id);
      const isSeen = record !== undefined && now.row(record);
      if (known?.has(id)) found.named.set(id, isSeen);
      if (isSeen && unseen.has(id)) found.mustFetch = true;
      if (!isSeen || found.mustFetch) continue;
      // A new revision can be read by everyone who sees the record. The others, also those that changed with the time, only count if they look different to this person.
      const old = before.stage.record(tableId, id);
      if (old?.revision === record.revision && before.row(old)) {
        if (!isSaved && !showing.has(id)) continue;
        compared += 1;
        if (compared > limits.comparedAtOnce) { found.mustFetch = true; continue; }
        if (JSON.stringify(read(before, old)) === JSON.stringify(read(now, record))) continue;
      }
      if (found.changed.length === limits.changedAtOnce) found.mustFetch = true; else found.changed.push(read(now, record));
    }
    return found;
  }

  /** The messages about it. From here on it counts as told. */
  told(found: readonly Found[], gate: Gate, { userId, budget, limits }: Delivery): News[] {
    return found.flatMap(({ tableId, changed, mustFetch, named }): News[] => {
      const known = this.#tables.get(tableId);
      const gone = [...named].filter(([id, isSeen]) => !isSeen && known?.get(id)).map(([id]) => id);
      for (const [id, isSeen] of named) known?.set(id, isSeen);
      if (changed.length === 0 && gone.length === 0 && !mustFetch) return [];
      const fits = !mustFetch && JSON.stringify(changed).length <= limits.messageLength && budget.take(gate, userId, tableId, changed);
      if (fits) return [{ type: 'records', tableId, ...this.#onPage, changed, gone }];
      // The query may be refused when the read limit is used up, so what is gone is said anyway.
      const fetch: News = { type: 'table', tableId, ...this.#onPage };
      return gone.length > 0 ? [{ type: 'records', tableId, ...this.#onPage, changed: [], gone }, fetch] : [fetch];
    });
  }

  comments(stage: Linking, changes: Changes, gate: Gate): News[] {
    const eyes = new Eyes(stage, gate);
    return [...this.#tables.keys()].filter((tableId) => !gate.table(tableId).withoutComments).flatMap((tableId) => {
      const seen = [...changes.comments.get(tableId) ?? []].filter((id) => isVisible(eyes, tableId, id));
      const counts = commentCounts(stage.db, seen);
      return seen.map((recordId) => ({ type: 'comments', tableId, recordId, count: counts.get(recordId) ?? 0, ...this.#onPage }) as const);
    });
  }
}

const isVisible = (eyes: Eyes, tableId: Id<'table'>, id: RecordId): boolean => {
  if (!eyes.access(tableId).permissions.has('record.read')) return false;
  const record = eyes.stage.record(tableId, id);
  return record !== undefined && eyes.row(record);
};

export function doorFrom(door: LiveDoor | undefined): Door {
  return door ? { via: 'page', pageId: door.page, draft: door.draft === '1', ...(door.item === undefined ? {} : { item: door.item }) } : { via: 'base' };
}
/** What the page sorts, groups and measures by without showing it. What only its filter reads is left out: such a change shows when a record comes or goes, and otherwise is nobody's business. */
function unseenFields(fields: readonly Field[], { doorFields, doorFilter, doorSort }: TableAccess): Field[] {
  if (!doorFields?.size) return [];
  const filtered = doorFilter ? fieldsInFilter(doorFilter) : new Set<string>();
  const sorted = new Set<string>(doorSort?.map(({ fieldId }) => fieldId));
  return fields.filter(({ id }) => doorFields.has(id) && (sorted.has(id) || !filtered.has(id)));
}
