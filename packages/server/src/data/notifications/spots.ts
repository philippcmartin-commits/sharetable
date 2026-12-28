import { sourcesIn } from '@sharetable/shared';
import type { Door, Id, StoredRecord } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import type { Gate } from '../gate.ts';
import type { Reading } from '../memory/stage.ts';
import { readConfig, storedInterfaces, storedPages } from '../pages/stored.ts';
import { Sight } from '../records/sight.ts';

/** A page on which people read comments about records of this table. */
interface CommentPage { interfaceId: Id<'interface'>; pageId: Id<'page'>; /** Its place on a dashboard, else null. */ item: number | null; name: string; tableId: Id<'table'> }
/** Where one person finds a record, and what they see of it there. `page` null: in the base. */
export interface Spot { page: CommentPage | null; sight: Sight }

/** The page made for one record comes first, a list on a dashboard last. */
const RANKS = { record: 0, list: 1, dashboard: 2 } as const;

/** Published pages of a base that have comments. Numbers and charts open no record. Only read when somebody needs them. */
export function commentPages(db: Database, baseId: Id<'base'>): () => readonly CommentPage[] {
  let found: CommentPage[] | null = null;
  return () => (found ??= storedInterfaces(db, baseId).flatMap(({ id: interfaceId }) => storedPages(db, interfaceId).flatMap((page) => {
    const config = readConfig(page.published);
    if (config?.type !== 'record' && config?.type !== 'list' && config?.type !== 'dashboard') return [];
    return sourcesIn(config).filter(({ item, source }) => source.allowComments && (config.type !== 'dashboard' || (item !== null && config.items[item]?.kind === 'list')))
      .map(({ item, source }) => ({ rank: RANKS[config.type], page: { interfaceId, pageId: page.id, item, name: page.name, tableId: source.tableId } }));
  })).sort((a, b) => a.rank - b.rank).map(({ page }) => page));
}

/** Where one person finds records of one base at this moment: in the base if they see them there, else on a published page with comments. */
export class Spots {
  readonly #stage: Reading;
  readonly #gate: Gate;
  readonly #pages: () => readonly CommentPage[];
  readonly #base: Spot;
  readonly #others = new Map<CommentPage, Spot>();
  readonly #found = new Map<string, Spot | null>();
  constructor(stage: Reading, gate: Gate, pages: () => readonly CommentPage[]) {
    this.#stage = stage; this.#gate = gate; this.#pages = pages;
    this.#base = { page: null, sight: new Sight(stage, gate) };
  }

  /** null: nowhere. `fieldId`: only where they see this field, too. */
  find(record: StoredRecord, fieldId: Id<'field'> | null): Spot | null {
    const key = `${record.id} ${fieldId}`;
    let spot = this.#found.get(key);
    if (spot === undefined) this.#found.set(key, spot = this.#look(record, fieldId));
    return spot;
  }
  #look(record: StoredRecord, fieldId: Id<'field'> | null): Spot | null {
    const shows = ({ sight }: Spot): boolean => (fieldId === null || sight.field(record.tableId, fieldId) !== 'hidden') && sight.row(record);
    if (shows(this.#base)) return this.#base;
    for (const page of this.#pages()) {
      if (page.tableId !== record.tableId) continue;
      const spot = this.#on(page);
      if (shows(spot)) return spot;
    }
    return null;
  }
  #on(page: CommentPage): Spot {
    let spot = this.#others.get(page);
    if (!spot) {
      const door: Door = { via: 'page', pageId: page.pageId, draft: false, ...(page.item === null ? {} : { item: page.item }) };
      this.#others.set(page, spot = { page, sight: new Sight(this.#stage, this.#gate.through(door)) });
    }
    return spot;
  }
}
