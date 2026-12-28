import type { Id, StoredRecord } from '@sharetable/shared';
import type { CellContext } from '../cells/context.ts';
import type { Database } from '../../db/open.ts';
import { contextOf } from './names.ts';
import type { BaseSchema } from './schema.ts';
import type { Reading } from './stage.ts';

/**
 * The base as it was before some changes, laid over how it is now. With the same `Eyes` on both, one can tell what a person sees differently.
 * Time, fields, people and files are those of now, so it is no use after fields were converted.
 */
export class Before implements Reading {
  readonly db: Database;
  readonly nowMs: number;
  readonly schema: BaseSchema;
  readonly context: CellContext;
  readonly #now: Reading;
  readonly #changed: ReadonlyMap<Id<'record'>, StoredRecord | null>;

  /** `changed`: these records as they were. null: not there at that time. */
  constructor(now: Reading, changed: ReadonlyMap<Id<'record'>, StoredRecord | null>) {
    this.#now = now; this.#changed = changed;
    this.db = now.db; this.nowMs = now.nowMs; this.schema = now.schema;
    this.context = contextOf(this);
  }
  record(tableId: Id<'table'>, id: Id<'record'>): StoredRecord | undefined {
    const before = this.#changed.get(id);
    if (before === undefined) return this.#now.record(tableId, id);
    return before?.tableId === tableId ? before : undefined;
  }
  find(id: Id<'record'>): StoredRecord | undefined {
    const before = this.#changed.get(id);
    return before === undefined ? this.#now.find(id) : before ?? undefined;
  }
  *records(tableId: Id<'table'>): Generator<StoredRecord> {
    for (const record of this.#now.records(tableId)) if (!this.#changed.has(record.id)) yield record;
    for (const before of this.#changed.values()) if (before?.tableId === tableId) yield before;
  }
}
