import { setImmediate } from 'node:timers/promises';
import type { Id } from '@sharetable/shared';
import type { RecordStore } from '../records/store.ts';
import { prepared } from '../memory/statements.ts';
import { Breaks } from '../moving/pace.ts';
import { Activity } from './activity.ts';
import { countContent } from './content.ts';
import type { Content } from './content.ts';
import { livePlaces } from './places.ts';
import { countRuns } from './runs.ts';
import type { Runs } from './runs.ts';

const DAY_MS = 86_400_000;
/** So that counting never takes more than one percent of the time, and what is small is nearly always new. */
const [LEAST_MS, MOST_MS, TIMES] = [10_000, 300_000, 100];

export interface CountsParts {
  store: Pick<RecordStore, 'db' | 'nowMs'>;
  /** How many have a role in a base. From the access service, which stands above this folder. */ peopleIn: (baseId: Id<'base'>, breaks: Breaks) => Promise<number>;
  /** How long runs are looked at, in days. */ runDays: () => number;
  onError: (error: unknown) => void; /** Milliseconds that only go forward. For tests. */ elapsed?: () => number;
}
/** What is known now. Each part is null until it was counted once. */
export interface Counted {
  content: { at: string; tables: Content } | null; activity: { at: string; tables: Activity['tables']; runs: Runs } | null;
  people: ReadonlyMap<Id<'base'>, number>; isCounting: boolean;
}
class Closed extends Error {}

/**
 * The numbers for the overview that take long. One for the whole server: it counts everything at once, with breaks, and only when somebody asks.
 * Whoever asks gets at once what is known, and with it whether something newer is on its way. It knows nothing of rights: `overviewOf` is told what to show.
 */
export class OverviewCounts {
  readonly #parts: CountsParts;
  readonly #elapsed: () => number;
  readonly #activity = new Activity();
  #known: Omit<Counted, 'isCounting'> = { content: null, activity: null, people: new Map() };
  #running: Promise<void> | null = null;
  #nextAt = 0;
  #places = '';
  #isClosed = false;
  constructor(parts: CountsParts) { this.#parts = parts; this.#elapsed = parts.elapsed ?? (() => performance.now()); }

  /** Starts a count if the last one is too old, or if it is about something else: other tables, for example those of a base that has just arrived, other days or time zones. */
  ask(): Counted {
    const places = this.#fingerprint();
    if (!this.#running && !this.#isClosed && (places !== this.#places || this.#elapsed() >= this.#nextAt)) {
      this.#places = places;
      this.#running = this.#count().finally(() => { this.#running = null; });
    }
    return { ...this.#known, isCounting: this.#running !== null };
  }
  /** Never fails. */ async settled(): Promise<void> { await this.#running; }
  /** The one that is running stops at its next break. */
  async close(): Promise<void> { this.#isClosed = true; await this.settled(); }

  #fingerprint(): string {
    const row = prepared(this.#parts.store.db, `SELECT count(*) AS total, total(t.rowid) AS rows FROM tables t JOIN bases b ON b.id = t.base_id JOIN workspaces w ON w.id = b.workspace_id
      WHERE t.deleted_at IS NULL AND b.deleted_at IS NULL AND w.deleted_at IS NULL`).get();
    const zones = prepared(this.#parts.store.db, 'SELECT group_concat(time_zone) AS zones FROM (SELECT time_zone FROM bases WHERE deleted_at IS NULL ORDER BY rowid)').get();
    return [row?.['total'], row?.['rows'], this.#parts.runDays(), zones?.['zones']].join(' ');
  }
  async #count(): Promise<void> {
    const { store, peopleIn, runDays, onError } = this.#parts;
    const { db } = store;
    const going = (): void => { if (this.#isClosed) throw new Closed(); };
    const at = (): string => new Date(store.nowMs).toISOString();
    const began = this.#elapsed();
    try {
      // The answer to whoever asked goes out first.
      await setImmediate();
      going();
      const [people, breaks] = [new Map<Id<'base'>, number>(), new Breaks()];
      for (const { id } of livePlaces(db)) { people.set(id, await peopleIn(id, breaks)); await breaks.maybe(); going(); }
      this.#known = { ...this.#known, people };
      const contentAt = at();
      this.#known = { ...this.#known, content: { tables: await countContent(db, going), at: contentAt } };
      const activityAt = at();
      await this.#activity.readOn(db, store.nowMs, going);
      const runs = await countRuns(db, new Date(store.nowMs - runDays() * DAY_MS).toISOString(), going);
      this.#known = { ...this.#known, activity: { tables: this.#activity.tables, runs, at: activityAt } };
    } catch (error) { if (!(error instanceof Closed)) onError(error); }
    const now = this.#elapsed();
    this.#nextAt = now + Math.min(MOST_MS, Math.max(LEAST_MS, (now - began) * TIMES));
  }
}
