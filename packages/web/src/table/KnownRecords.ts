import type { ApiRecord } from '@sharetable/shared';
import type { OwnValues } from './OwnValues.ts';

export interface Known extends ApiRecord {
  readAt: number; /** Number of the colour rule that it matches. */ rule: number | null;
  /** How many it has, as far as this person reads any. */ comments: number; /** When that was. */ commentsAt: number;
}
/** What only a list tells about a record. */
type Beside = Pick<Known, 'rule' | 'comments'>;
/** Deleted records that are remembered. An answer that is older than so many of them is no longer on its way. */
const MOST_GONE = 5000;

/** Records by ID, each as new as it was ever seen. What is older never takes the place of something newer, see `LiveMessage`. */
export class KnownRecords {
  readonly #records = new Map<string, Known>();
  /** As the server sent them, while the screen shows other values. */ readonly #real = new Map<string, Known>();
  /** When it was said that a record is gone. */ readonly #gone = new Map<string, number>();

  readonly #own: OwnValues;
  constructor(own: OwnValues) { this.#own = own; }

  get(id: string): Known | undefined { return this.#records.get(id); }
  confirmed(id: string): Known | undefined { return this.#real.get(id) ?? this.#records.get(id); }
  /** Deleted or out of sight, and this answer is from before that. */
  isGone(id: string, readAt: number): boolean { return (this.#gone.get(id) ?? -Infinity) >= readAt; }
  isNews(id: string, readAt: number): boolean { return !this.isGone(id, readAt) && (this.#records.get(id)?.readAt ?? -Infinity) <= readAt; }
  /** `beside`: undefined if the answer doesn't tell. Then it is as before. */
  set(record: ApiRecord, readAt: number, beside?: Beside): void {
    const { rule = null, comments = 0, commentsAt = -Infinity } = this.#records.get(record.id) ?? {};
    const isNewer = beside !== undefined && commentsAt <= readAt;
    this.#show({ ...record, readAt, rule: beside ? beside.rule : rule, ...(isNewer ? { comments: beside.comments, commentsAt: readAt } : { comments, commentsAt }) });
    this.#gone.delete(record.id);
  }
  /** false: nothing on the screen is different. */
  count(id: string, comments: number, readAt: number): boolean {
    const real = this.confirmed(id);
    if (!real || real.commentsAt > readAt) return false;
    this.#show({ ...real, comments, commentsAt: readAt });
    return real.comments !== comments;
  }
  /** After own values have come or gone. false: there is no such record here. */
  repaint(id: string): boolean {
    const real = this.confirmed(id);
    if (real) this.#show(real);
    return real !== undefined;
  }
  #show(real: Known): void {
    this.#records.set(real.id, this.#own.over(real));
    if (this.#own.has(real.id)) this.#real.set(real.id, real); else this.#real.delete(real.id);
  }
  /** false: the news is old, the record was seen after that. */
  lose(id: string, readAt: number): boolean {
    if ((this.#records.get(id)?.readAt ?? -Infinity) > readAt) return false;
    this.#records.delete(id); this.#real.delete(id);
    this.#gone.delete(id); this.#gone.set(id, readAt);
    for (const oldest of this.#gone.keys()) { if (this.#gone.size <= MOST_GONE) break; this.#gone.delete(oldest); }
    return true;
  }
  keepOnly(isWanted: (id: string) => boolean): void { for (const id of this.#records.keys()) if (!isWanted(id)) { this.#records.delete(id); this.#real.delete(id); } }
}
