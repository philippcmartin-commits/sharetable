import { t } from '@sharetable/shared';
import type { ApiRecord, FilterGroup, ReadCell } from '@sharetable/shared';
import type { AppSide, HostQuery } from '@sharetable/extension-kit/host';
import { changesOf } from '../../table/openChanges.ts';
import { TableData } from '../../table/TableData.ts';
import type { ListAsk } from '../../table/TableData.ts';
import { askedFilter, bothOf, conditionsIn } from '../../table/viewConfig.ts';
import type { Held } from './held.ts';
import { wordsFor } from './words.ts';

type News = Parameters<Parameters<AppSide['watch']>[2]>[0];
const SOON_MS = 20;
const NOTHING: News = { records: [], hasMore: false, total: 0 };

/** What to ask the server for: the records of the place, and of those what the extension wants. null: it names a field that it doesn't have. */
function askOf({ fields, rules, table }: Pick<Held, 'fields' | 'rules' | 'table'>, { filter, sort, search }: Omit<HostQuery, 'limit'>): { ask: ListAsk; deciding: Set<string> | null } | null {
  const chosen = [...new Set(Object.values(fields).flat().map(({ id }) => id))];
  const own = filter && filter.items.length > 0 ? filter as FilterGroup : null;
  const place = rules?.filter && rules.filter.items.length > 0 ? rules.filter : null;
  if ([...conditionsIn(own), ...sort].some(({ fieldId }) => !(chosen as string[]).includes(fieldId))) return null;
  const order = sort.length > 0 ? sort : (rules?.sort ?? []).filter(({ fieldId }) => table.fields.some(({ id }) => id === fieldId));
  const both = place ? bothOf(own ? askedFilter(own) : undefined, askedFilter(place)) : own && askedFilter(own);
  const deciding = new Set<string>([...conditionsIn(own), ...conditionsIn(place), ...order].map(({ fieldId }) => fieldId));
  return {
    // Searching looks in the fields that are asked for. So these are only the chosen ones, even if others decide which records there are.
    ask: { fields: chosen, summaries: [], group: [], ...(both ? { filter: both } : {}), ...(search ? { search } : {}), ...(order.length > 0 ? { sort: order.map(({ fieldId, direction }) => ({ field: fieldId, direction })) } : {}) },
    deciding: [...deciding].every((id) => (chosen as string[]).includes(id)) ? deciding : null,
  };
}

/** One list that an extension has open. */
class OpenList {
  readonly #query: HostQuery;
  readonly #news: (news: News) => void;
  #data: TableData | null = null;
  #held: Held | null = null;
  #leave: () => void = () => {};
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(query: HostQuery, news: (news: News) => void) { this.#query = query; this.#news = news; }
  /** Also for a list that is open: with the conditions and rights of now. */
  open(held: Held | undefined): void {
    this.#held = held ?? null;
    if (!held) { this.close(); this.#news(NOTHING); return; }
    const wanted = askOf(held, this.#query);
    if (!wanted) { this.close(); this.#news({ trouble: t('The extension got other fields. It has to start again') }); return; }
    if (this.#data?.baseId !== held.base.id || this.#data.tableId !== held.table.id) this.#connect(held);
    this.#data?.show(wanted.ask, wanted.deciding);
  }
  #connect(held: Held): void {
    this.close();
    const data = new TableData(held.base.id, held.table.id);
    const detach = changesOf({ baseId: held.base.id, tableId: held.table.id }).attach(data);
    const unsubscribe = data.state.subscribe(() => { this.#timer ??= setTimeout(() => { this.#timer = undefined; this.#tell(data); }, SOON_MS); });
    data.want(0, this.#query.limit);
    this.#data = data;
    this.#leave = () => { unsubscribe(); detach(); data.close(); };
  }
  /** Everything or nothing: an extension that counts records must not count half of them. */
  #tell(data: TableData): void {
    const { head, error, isOutdated, isOpening } = data.state.get();
    if (error !== null && !isOpening && this.#held) { this.#news({ trouble: wordsFor(error, this.#held).message }); return; }
    if (!head || isOutdated) return;
    const records: { id: string; fields: Record<string, ReadCell> }[] = [];
    for (let place = 0; place < Math.min(head.count, this.#query.limit); place += 1) {
      const record = data.at(place);
      if (record === undefined) return;
      if (record) records.push({ id: record.id, fields: record.fields as Record<string, ReadCell> });
    }
    this.#news({ records, hasMore: head.count > this.#query.limit, total: head.count });
  }
  confirmed(id: string): ApiRecord | undefined { return this.#data?.confirmed(id); }
  /** Records came or went. */
  again({ base, table }: Held): void { if (this.#data?.baseId === base.id && this.#data.tableId === table.id) void this.#data.reopen(); }
  close(): void { clearTimeout(this.#timer); this.#timer = undefined; this.#leave(); this.#leave = () => {}; this.#data = null; }
}

/** All lists of one extension that runs. */
export class OpenLists {
  readonly #open = new Map<OpenList, string>();
  watch(table: string, held: Held | undefined, query: HostQuery, news: (news: News) => void): () => void {
    const list = new OpenList(query, news);
    this.#open.set(list, table);
    list.open(held);
    return () => { this.#open.delete(list); list.close(); };
  }
  /** Conditions or rights of the place are others now. */
  renew(held: Readonly<Record<string, Held>>): void { for (const [list, table] of this.#open) list.open(held[table]); }
  again(held: Held): void { for (const list of this.#open.keys()) list.again(held); }
  confirmed(id: string): ApiRecord | undefined { for (const list of this.#open.keys()) { const record = list.confirmed(id); if (record) return record; } return undefined; }
  close(): void { for (const list of this.#open.keys()) list.close(); this.#open.clear(); }
}
