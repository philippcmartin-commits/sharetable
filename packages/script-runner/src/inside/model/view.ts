import type { ScriptTable } from '../../../../shared/src/index.ts';
import { SHOWN } from '../show.ts';
import type { Shown } from '../show.ts';
import type { QueryResult, Record } from './query.ts';
import { selectRecord, selectRecords } from './selecting.ts';
import type { Source } from './selecting.ts';

type ScriptView = ScriptTable['views'][number];
export class View {
  readonly #view: ScriptView;
  readonly #source: Source;
  constructor(view: ScriptView, source: Source) { this.#view = view; this.#source = { ...source, viewId: view.id }; }

  get id(): string { return this.#view.id; }
  get name(): string { return this.#view.name; }
  get type(): string { return this.#view.type; }
  get url(): string { return this.#view.url; }
  async selectRecordsAsync(options?: unknown): Promise<QueryResult> { return await selectRecords(this.#source, options); }
  async selectRecordAsync(recordId: unknown, options?: unknown): Promise<Record | null> { return await selectRecord(this.#source, recordId, options); }
  toJSON(): unknown { return { id: this.id, name: this.name, type: this.type }; }
  [SHOWN](): Shown { return { kind: 'View', values: { id: this.id, name: this.name, type: this.type } }; }
}
