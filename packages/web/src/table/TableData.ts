import { LIST_LIMITS, t } from '@sharetable/shared';
import type { ApiRecord, Id, ListAnswer, ListHead, LiveMessage } from '@sharetable/shared';
import { ApiError } from '../api/ApiError.ts';
import { isMeantFor } from '../api/door.ts';
import { live } from '../state/live.ts';
import { createStore } from '../state/store.ts';
import type { Store } from '../state/store.ts';
import { newAdder } from './adder.ts';
import { FollowedRecord } from './FollowedRecord.ts';
import { FreshRecord } from './FreshRecord.ts';
import { KnownRecords } from './KnownRecords.ts';
import type { Known } from './KnownRecords.ts';
import { OwnValues } from './OwnValues.ts';
import { choosesSame, requestList } from './listRequest.ts';
import type { Asked, ListAsk, Part, Wish } from './listRequest.ts';
import { farthest, gapsIn, piecesOf } from './stretches.ts';
import type { Stretch } from './stretches.ts';
import { NOT_OPENED } from './tableState.ts';
import type { TableState } from './tableState.ts';

export type { ListAsk, Part };
export type { Known };

/** Why a list is opened. `asked`: other settings, or the person wants it now. `planned`: something has changed. `forgotten`: the server doesn't have the old one any more. */
type Why = 'asked' | 'planned' | 'forgotten';
const { window: MOST } = LIST_LIMITS;
/** Around what is on the screen, in each direction. */ const AHEAD = 60;
/** Places kept. Those furthest away are dropped first. */ const KEPT = 4000;
const PAUSE_MS = 2000;
/** Requests at once while a new list is fetched. */ const AT_ONCE = 4;

/** The records of one table as one list on the screen: loads what is needed, and follows the changes of others. */
export class TableData {
  readonly baseId: Id<'base'>; readonly tableId: Id<'table'>;
  readonly state: Store<TableState> = createStore(NOT_OPENED);
  readonly adder = newAdder();
  /** See there. Without it the list may be the same: then nothing moves when somebody leaves it. */
  readonly fresh = new FreshRecord(() => { if (this.state.get().head?.outside) this.refresh(); });
  readonly #own = new OwnValues();
  readonly #known = new KnownRecords(this.#own);
  readonly #followed: FollowedRecord;
  readonly #places = new Map<number, Id<'record'> | null>();
  readonly #placeOf = new Map<string, number>();
  readonly #key = Symbol('table');
  #ask: ListAsk | null = null;
  /** What the list on the screen was opened with. The server only knows it together with that. */ #shown: Wish | null = null;
  /** Fields that decide about the order, the groups or the sums. null: any can. */ #deciding: ReadonlySet<string> | null = new Set();
  #wanted: (head: ListHead | null) => readonly Stretch[] = () => [[0, 100]];
  #ahead = AHEAD;
  /** The stretches depend on the groups, so a new list is only shown when all of them are there. */ #isEach = false;
  #part: Part | 'later' | null = null;
  #isWatched = false;
  #loading = false;
  #holds = 0;
  /** Those of the holds during which nothing at all may move. */ #still = 0;
  /** A list that isn't on the screen (any more). It is given back with the next request, so that a list the person still looks at never is. */ #spare: string | null = null;
  #turn = 0;
  #openedAt = 0;
  /** Answers from before this moment don't count any more, see `LiveMessage`. */ #validFrom = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #watchTimer: ReturnType<typeof setTimeout> | undefined;
  readonly #unlisten: () => void;

  constructor(baseId: Id<'base'>, tableId: Id<'table'>) {
    this.baseId = baseId; this.tableId = tableId;
    this.#followed = new FollowedRecord({ baseId, tableId }, this.#own, { get: () => this.state.get().followed, set: (followed) => { this.#change({ followed }); }, validFrom: () => this.#validFrom });
    this.#unlisten = live.listen((news) => {
      if (news.type === 'again' || news.type === 'againByLink' || news.type === 'access' || news.type === 'structure') { this.#validFrom = 'readAt' in news ? news.readAt : 0; this.refresh(); this.#followed.reload(); } else this.#hear(news);
    });
  }
  close(): void {
    this.#turn += 1; this.#ask = null;
    clearTimeout(this.#timer); clearTimeout(this.#watchTimer);
    this.#unlisten();
    void live.watch(this.#key, null); this.#followed.close();
  }

  /** `deciding`: the fields that sort, filter, group, colour or are summed up. */
  show(ask: ListAsk, deciding: ReadonlySet<string> | null): void {
    this.#deciding = ask.search ? null : deciding;
    if (JSON.stringify(ask) === JSON.stringify(this.#ask)) return;
    const isFirst = this.#ask === null;
    this.#wishFor(() => { this.#ask = ask; });
    if (!isFirst) { if (this.#isWatched) void this.#open('asked'); return; }
    void live.watch(this.#key, { baseId: this.baseId, tableId: this.tableId, records: new Set() }).then(() => { this.#isWatched = true; return this.#open('asked'); });
  }
  /** Only this part of what `show` asks for. 'later': nothing is fetched until the part is known. null: everything. */
  narrow(part: Part | 'later' | null): void {
    const filterOf = (one: typeof part) => JSON.stringify(typeof one === 'object' ? one?.filter : one);
    const isSame = filterOf(part) === filterOf(this.#part);
    this.#wishFor(() => { this.#part = part; });
    if (!isSame && this.#ask && this.#isWatched) void this.#open('asked');
  }
  /** These places are on the screen. */
  want(from: number, to: number): void { this.#wanted = () => [[Math.max(0, from), to]]; this.#ahead = AHEAD; this.#isEach = false; void this.#load(); }
  /** The same for several stretches, of lists side by side for example. It is asked again for each new list, because its groups stand elsewhere. */
  wantEach(stretches: (head: ListHead) => readonly Stretch[], ahead = AHEAD): void {
    this.#wanted = (head) => (head ? stretches(head) : [[0, 100]]); this.#ahead = ahead; this.#isEach = true;
    void this.#load();
  }
  /** undefined: not loaded yet. null: gone since the list was opened. */
  at(place: number): Known | null | undefined {
    const id = this.#places.get(place);
    return id === undefined ? undefined : id === null ? null : this.#known.get(id) ?? null;
  }
  /** The followed record has all its fields, others only those of the list. */
  record(id: string): Known | undefined { return this.#followed.get(id) ?? this.#known.get(id); }
  /** The same without values that are still on their way to the server. */
  confirmed(id: string): ApiRecord | undefined { return this.#followed.confirmed(id) ?? this.#known.confirmed(id); }
  /** Keeps one record at hand with all its fields, whether the list has it or not. */
  follow(id: Id<'record'> | null): void { this.#followed.follow(id); this.fresh.at(id, 'open'); }
  placeOf(id: string): number | null { return this.#placeOf.get(id) ?? null; }
  /** All records of these places, loaded if need be. Fails rather than leaving one out. Only complete while a `hold()` lasts, otherwise places far away are dropped again. */
  async fetch(places: readonly number[]): Promise<(Known | null)[]> {
    const { opened } = this.state.get();
    for (const place of places) {
      if (this.#places.has(place)) continue;
      const isLoaded = await this.#window(place, Math.min(MOST, (places.at(-1) ?? place) - place + 1)) && this.#places.has(place);
      if (!isLoaded || opened !== this.state.get().opened) throw this.state.get().error ?? new Error(t('The list has changed in the meantime. Nothing was done, try again.'));
    }
    return places.map((place) => this.at(place) ?? null);
  }
  /**
   * Until the answer is called, records are not dropped, and changes of others move nothing. `still`: other settings of the view wait too, and so does an answer
   * that is on its way already. That is for a cell that is being edited.
   */
  hold({ still = false }: { still?: boolean } = {}): () => void {
    this.#holds += 1; this.#still += still ? 1 : 0;
    let isOver = false;
    return () => { if (isOver) return; isOver = true; this.#holds -= 1; this.#still -= still ? 1 : 0; this.#plan(); this.#drop(); };
  }
  /** Fetches the list again as soon as nothing holds it. */
  refresh(): void { this.#change({ isStale: true }); this.#plan(); }
  /** At once, for example because records were deleted. */
  async reopen(near?: Id<'record'>): Promise<void> { await this.#open('asked', near); }

  /** Takes over records from an answer or a message. A change that can move something makes the list stale. */
  take(records: readonly ApiRecord[], readAt: number): void {
    let isStale = false;
    for (const record of records) {
      this.#followed.take(record, readAt);
      const before = this.#known.confirmed(record.id);
      if (!this.#known.isNews(record.id, readAt)) continue;
      if (before ? this.#decides(before, record) : this.#mayFit(record)) isStale = true;
      if (before || this.#placeOf.has(record.id)) this.#known.set(record, readAt);
    }
    this.#change({ version: this.state.get().version + 1, ...(isStale ? { isStale } : {}) });
    if (isStale) this.#plan();
  }
  /** Shows other values until the answer is called, which is when the server has answered. */
  pretend(id: string, fields: Record<string, unknown>): () => void {
    const release = this.#own.add(id, fields);
    this.#repaint(id);
    return () => { release(); this.#repaint(id); };
  }
  #repaint(id: string): void { this.#followed.repaint(id); if (this.#known.repaint(id)) this.#change({ version: this.state.get().version + 1 }); }

  #decides(old: ApiRecord, next: ApiRecord): boolean {
    if (this.#deciding === null) return old.revision !== next.revision;
    return [...this.#deciding].some((id) => JSON.stringify(old.fields[id]) !== JSON.stringify(next.fields[id]));
  }
  #mayFit(record: ApiRecord): boolean { return typeof this.#part !== 'object' || this.#part === null || this.#part.fits(record); }
  #hear(message: LiveMessage): void {
    if (!('tableId' in message) || message.tableId !== this.tableId || !isMeantFor(this.baseId, message.door)) return;
    if (message.type === 'table') { this.#validFrom = message.readAt; this.refresh(); this.#followed.reload(); }
    if (message.type === 'comments' && this.#known.count(message.recordId, message.count, message.readAt)) this.#change({ version: this.state.get().version + 1 });
    if (message.type !== 'records') return;
    for (const id of message.gone) {
      this.#followed.lose(id, message.readAt);
      if (!this.#known.lose(id, message.readAt)) continue;
      const place = this.#placeOf.get(id);
      this.#placeOf.delete(id);
      if (place !== undefined) this.#places.set(place, null);
    }
    this.take(message.changed, message.readAt);
    if (message.gone.length > 0) this.refresh();
  }
  #plan(): void {
    clearTimeout(this.#timer);
    if (!this.state.get().isStale || this.#holds > 0 || !this.#ask) return;
    this.#timer = setTimeout(() => { void this.#open('planned'); }, Math.max(50, this.#openedAt + PAUSE_MS - Date.now()));
  }
  #mustWait(why: Why): boolean { return this.state.get().head !== null && why !== 'forgotten' && (this.#still > 0 || (why === 'planned' && this.#holds > 0)); }
  async #open(why: Why, near?: Id<'record'>): Promise<void> {
    if (!this.#ask || this.#part === 'later') return;
    clearTimeout(this.#timer);
    // When nothing holds it any more, it is planned.
    if (this.#mustWait(why)) { this.#turn += 1; this.#change({ isStale: true, isOpening: false }); return; }
    const turn = ++this.#turn;
    const { head } = this.state.get();
    const [from, to] = this.#wanted(head)[0] ?? [0, 0];
    // The first record on the screen stays where it is.
    const anchor = near ?? (this.#isEach ? undefined : this.#places.get(from)) ?? undefined;
    const lead = near === undefined ? 0 : Math.min(20, from);
    this.#change({ isOpening: true, isStale: false });
    try {
      const spare = this.#spare;
      const wish = this.#wish();
      this.#spare = null;
      const answer = await this.#request(wish, { start: anchor ? 0 : from, size: Math.min(MOST, to - from + this.#ahead), ...(anchor ? { near: { id: anchor, lead } } : {}),
        ...(this.fresh.id ? { keep: [this.fresh.id as Id<'record'>] } : {}), ...(spare ? { replaces: spare } : {}) });
      const others = turn === this.#turn && this.#isEach && answer.head ? await this.#others(answer, answer.head, wish) : [];
      if (turn !== this.#turn || this.#mustWait(why)) {
        this.#spare = answer.head?.list ?? null;
        if (turn === this.#turn) this.#change({ isStale: true, isOpening: false });
        return;
      }
      if (answer.readAt < this.#validFrom) { this.#spare = answer.head?.list ?? null; this.refresh(); return; }
      this.#openedAt = Date.now();
      const isSame = choosesSame(wish, this.#shown);
      this.#spare = head?.list ?? null; this.#shown = wish;
      this.#places.clear(); this.#placeOf.clear();
      for (const one of [answer, ...others]) this.#put(one);
      this.#drop();
      const { version, opened, selects } = this.state.get();
      this.#change({ head: answer.head, version: version + 1, opened: opened + 1, selects: isSame ? selects : selects + 1, isOpening: false, error: null, isOutdated: false });
      void this.#load();
      // Still stale, so whatever asks for the next list gets it. Not by itself: what can't work would be tried forever.
    } catch (error) { if (turn === this.#turn) this.#change({ isOpening: false, isStale: true, isOutdated: true, error }); }
  }
  async #load(): Promise<void> {
    if (this.#loading || !this.state.get().head) return;
    this.#loading = true;
    try {
      for (;;) {
        const { head, opened } = this.state.get();
        const [gap] = head ? gapsIn(this.#wanted(head), this.#ahead, head.count, (place) => this.#places.has(place)) : [];
        if (!gap) return;
        if (!await this.#window(gap[0], gap[1] - gap[0]) && opened === this.state.get().opened) return;
      }
    } finally { this.#loading = false; }
  }
  /** What else is on the screen of a list that was just opened. If something can't be fetched, it is loaded later like any other place. */
  async #others(first: ListAnswer, head: ListHead, wish: Wish): Promise<ListAnswer[]> {
    const end = first.start + first.records.length;
    const pieces = piecesOf(gapsIn(this.#wanted(head), 0, head.count, (place) => place >= first.start && place < end), MOST);
    const turn = this.#turn;
    const found: ListAnswer[] = [];
    const work = async (): Promise<void> => {
      for (let piece = pieces.shift(); piece && turn === this.#turn; piece = pieces.shift()) {
        const [from, to] = piece;
        const answer = await this.#request(wish, { list: head.list, start: from, size: to - from });
        found.push(answer);
        // Whoever may not export gets shorter answers than asked for.
        const got = answer.records.length;
        if (got > 0 && from + got < to) pieces.push([from + got, to]);
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work)).catch(() => {});
    return found;
  }
  /** false: nothing came. */
  async #window(start: number, size: number): Promise<boolean> {
    const { head, opened } = this.state.get();
    if (!head) return false;
    try {
      const answer = await this.#request(this.#shown ?? this.#wish(), { list: head.list, start, size: Math.min(MOST, size) });
      if (opened !== this.state.get().opened) return false;
      this.#put(answer);
      this.#drop();
      this.#change({ version: this.state.get().version + 1, ...(this.state.get().isOutdated ? {} : { error: null }) });
      return answer.records.length > 0;
    } catch (error) {
      if (opened !== this.state.get().opened) return false;
      // The server has forgotten the list.
      if (error instanceof ApiError && error.path[0] === 'list') await this.#open('forgotten'); else this.#change({ error });
      return false;
    }
  }
  #wish(): Wish { return { ask: this.#ask, part: typeof this.#part === 'object' ? this.#part : null }; }
  #wishFor(change: () => void): void {
    const before = this.#wish();
    change();
    if (!choosesSame(before, this.#wish())) { this.fresh.forget(); this.#change({ selects: this.state.get().selects + 1 }); }
  }
  #request(wish: Wish, place: Partial<Asked>): Promise<ListAnswer> { return requestList({ baseId: this.baseId, tableId: this.tableId }, wish, place); }
  #put({ start, records, colors, comments, readAt }: ListAnswer): void {
    for (const [index, record] of records.entries()) {
      const isThere = record !== null && !this.#known.isGone(record.id, readAt);
      this.#places.set(start + index, isThere ? record.id as Id<'record'> : null);
      if (!isThere) continue;
      this.#placeOf.set(record.id, start + index);
      if (this.#known.isNews(record.id, readAt)) this.#known.set(record, readAt, { rule: colors[index] ?? null, comments: comments?.[record.id] ?? 0 });
    }
    clearTimeout(this.#watchTimer);
    this.#watchTimer = setTimeout(() => { if (this.#ask) void live.watch(this.#key, { baseId: this.baseId, tableId: this.tableId, records: new Set(this.#placeOf.keys() as Iterable<Id<'record'>>) }); }, 100);
  }
  #drop(): void {
    if (this.#holds > 0) return;
    this.#known.keepOnly((id) => this.#placeOf.has(id));
    if (this.#places.size <= KEPT) return;
    for (const place of farthest(this.#places.keys(), this.#wanted(this.state.get().head), this.#ahead, this.#places.size - KEPT / 2)) {
      const id = this.#places.get(place);
      this.#places.delete(place);
      if (id) this.#placeOf.delete(id);
    }
    this.#known.keepOnly((id) => this.#placeOf.has(id));
  }
  #change(changes: Partial<TableState>): void { this.state.set((before) => ({ ...before, ...changes })); }
}
