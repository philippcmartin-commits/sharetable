import { COMPUTED_TYPES } from '@sharetable/shared';
import type { EventKind, Field, Id, RecordEvent, StoredCell, StoredRecord } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { cellOf, isEmptyCell } from '../cells/context.ts';
import type { CellContext } from '../cells/context.ts';
import { rowsTo } from './linkRows.ts';
import type { Hold } from './memory.ts';
import { contextOf } from './names.ts';
import { sameCell } from './sameCell.ts';
import { withField } from './schema.ts';
import type { BaseSchema, LinkField } from './schema.ts';
import { prepared } from './statements.ts';

/**
 * Works out the computed cells after a change. Called once per transaction, after the direct changes and before the events.
 * It reads `stage.changes()`, follows links with `stage.linking()` and writes with `stage.setComputed()`.
 */
export type Recalculate = (stage: Stage) => void;

export type ChangeKind = 'created' | 'updated' | 'deleted' | 'restored';
export interface RecordChange {
  readonly tableId: Id<'table'>; readonly id: Id<'record'>; readonly kind: ChangeKind;
  /** null for a new record. For a restored one: as it was in the trash. */ readonly before: StoredRecord | null;
  /** For a deleted record: as it went to the trash. */ readonly after: StoredRecord;
  /**
   * Fields that differ from before, links and computed ones included. Empty: nothing changed in the end.
   * For "created" and "restored", computed fields need working out even if nothing they read is listed.
   */
  readonly fieldIds: ReadonlySet<Id<'field'>>;
}
/** Something that happened at a record without changing it. */
interface Signal { kind: Extract<EventKind, 'buttonClicked' | 'commentCreated' | 'reactionAdded'>; tableId: Id<'table'>; recordId: Id<'record'>; subject: NonNullable<RecordEvent['subject']> }
/** A record this transaction works on. `after` is a copy, changed in place until the COMMIT. */
interface Draft {
  readonly tableId: Id<'table'>; readonly id: Id<'record'>; kind: ChangeKind; readonly isNew: boolean;
  readonly before: StoredRecord | null; readonly after: StoredRecord;
  readonly touched: Set<Id<'field'>>;
  /** Changed by the person or automation, not by recalculation. */ readonly edited: Set<Id<'field'>>;
}

/**
 * All changes of one transaction on top of the memory. Reading shows the base as it is after the changes so far.
 * Cells are written to the database at the end; new records, rows of links and new options at once. Until the COMMIT the memory knows nothing of it.
 */
export class Stage {
  /** The open transaction. For the data layer only. */ readonly db: Database;
  readonly nowMs: number;
  readonly now: string;
  /** Names of records, people and files, as they are inside the transaction. */ readonly context: CellContext;
  /** What an event says besides the change, for example the form that created the record. */ readonly subjects = new Map<Id<'record'>, RecordEvent['subject']>();
  /** Each becomes an event of its own, after those of the changes. */ readonly signals: Signal[] = [];
  /** Records where a comment or reaction was taken away, or a comment was edited or resolved. Open screens hear of it, automations don't. */ readonly withdrawn: Pick<Signal, 'tableId' | 'recordId'>[] = [];
  /** New options that came with values of records. */ readonly newOptions: { fieldId: Id<'field'>; names: readonly string[] }[] = [];
  /** People for whom a notification was written or taken away. */ readonly told = new Set<Id<'user'>>();
  readonly #hold: Hold;
  readonly #drafts = new Map<Id<'record'>, Draft>();
  readonly #checks: (() => void)[] = [];
  #schema: BaseSchema;

  constructor(db: Database, hold: Hold, nowMs: number) {
    this.db = db; this.#hold = hold; this.#schema = hold.schema; this.nowMs = nowMs; this.now = new Date(nowMs).toISOString();
    this.context = contextOf(this);
  }

  get schema(): BaseSchema { return this.#schema; }
  /** undefined: no such record, or it is in the trash. */
  record(tableId: Id<'table'>, id: Id<'record'>): StoredRecord | undefined {
    const draft = this.#drafts.get(id);
    if (draft) return draft.tableId === tableId && draft.kind !== 'deleted' ? draft.after : undefined;
    return this.#hold.table(tableId)?.get(id);
  }
  /** When only the ID is known, as for the name of a linked record. */
  find(id: Id<'record'>): StoredRecord | undefined {
    const draft = this.#drafts.get(id);
    if (draft) return draft.kind === 'deleted' ? undefined : draft.after;
    for (const tableId of this.#hold.held()) {
      const record = this.#hold.table(tableId)?.get(id);
      if (record) return record;
    }
    const row = prepared(this.db, 'SELECT table_id FROM records WHERE id = ? AND deleted_at IS NULL').get(id);
    return row && this.record(row['table_id'] as Id<'table'>, id);
  }
  /** All records of a table, in no particular order. */
  *records(tableId: Id<'table'>): Generator<StoredRecord> {
    const stored = this.#hold.table(tableId);
    for (const [id, record] of stored ?? []) {
      const draft = this.#drafts.get(id);
      if (!draft) yield record;
      else if (draft.kind !== 'deleted') yield draft.after;
    }
    for (const draft of [...this.#drafts.values()]) if (draft.tableId === tableId && draft.kind !== 'deleted' && !stored?.has(draft.id)) yield draft.after;
  }
  /** Records of the field's own table that link to at least one of these through it. */
  linking(field: LinkField, targets: Iterable<Id<'record'>>): Set<Id<'record'>> {
    const found = new Set<Id<'record'>>();
    const { reverseFieldId, tableId } = field.options;
    for (const target of targets) {
      const record = this.record(tableId, target);
      if (!record) continue;
      const ids = reverseFieldId ? (record.cells[reverseFieldId] ?? []) as Id<'record'>[] : rowsTo(this.db, field, target).filter((id) => this.record(field.tableId, id));
      for (const id of ids) found.add(id);
    }
    return found;
  }

  /** What changed so far, compared with the state before the transaction. In the order in which the records were first touched. */
  changes(): RecordChange[] {
    return [...this.#drafts.values()].map((draft) => this.#changeOf(draft));
  }
  /** As in `changes`, for one record. undefined: not touched. */
  change(id: Id<'record'>): RecordChange | undefined {
    const draft = this.#drafts.get(id);
    return draft && this.#changeOf(draft);
  }
  /** Fields edited directly whose value is another one now. */
  editedFields(id: Id<'record'>): Set<Id<'field'>> {
    const draft = this.#drafts.get(id);
    if (!draft) return new Set();
    const changed = this.#difference(draft);
    return new Set([...draft.edited].filter((fieldId) => changed.has(fieldId)));
  }
  isNew(id: Id<'record'>): boolean { return this.#drafts.get(id)?.isNew ?? false; }

  /** The result of a formula, lookup, rollup or count. false: it had this value already. */
  setComputed(tableId: Id<'table'>, id: Id<'record'>, fieldId: Id<'field'>, value: StoredCell): boolean {
    const field = this.#schema.fields.get(fieldId);
    if (!field || field.tableId !== tableId || !COMPUTED_TYPES.has(field.type)) throw new Error(`Field ${fieldId} is not a computed field of table ${tableId}`);
    // Most results stay the same. Looking first saves a copy of the record.
    const record = this.record(tableId, id);
    if (record && sameCell(record.cells[fieldId], isEmptyCell(value) ? null : value)) return false;
    return this.#put(this.#draft(tableId, id), fieldId, value);
  }
  /** `edited`: a person or automation changed this cell, so it counts for "modified". Cells of links are changed through records/links.ts only. */
  setCell(tableId: Id<'table'>, id: Id<'record'>, fieldId: Id<'field'>, value: StoredCell, edited: boolean): void {
    const draft = this.#draft(tableId, id);
    this.#put(draft, fieldId, value);
    if (edited) draft.edited.add(fieldId);
  }
  /** Who changed the record last, and when. */
  setModified(tableId: Id<'table'>, id: Id<'record'>, by: Id<'user'> | null): void {
    const draft = this.#draft(tableId, id);
    draft.after.modifiedAt = this.now;
    draft.after.modifiedBy = by;
    for (const field of this.#schema.tables.get(tableId)?.fields ?? []) if (field.type === 'modifiedTime' || field.type === 'modifiedBy') draft.touched.add(field.id);
  }
  /** When someone last edited this field. Kept only for fields that a formula asks about. */
  setEditedAt(tableId: Id<'table'>, id: Id<'record'>, fieldId: Id<'field'>, at: string): void {
    const { after } = this.#draft(tableId, id);
    after.editedAt = { ...after.editedAt, [fieldId]: at };
  }
  setRevision(id: Id<'record'>, revision: number): void {
    const draft = this.#drafts.get(id);
    if (!draft) throw new Error(`Record ${id} was not changed`);
    draft.after.revision = revision;
  }

  /** Its row is written at once, because rows of links refer to it. The cells follow at the end, like those of every record. */
  create(record: StoredRecord): void {
    prepared(this.db, `INSERT INTO records (id, table_id, number, revision, cells, created_at, created_by, modified_at, modified_by)
      VALUES (?, ?, ?, ?, '{}', ?, ?, ?, ?)`).run(record.id, record.tableId, record.number, record.revision, record.createdAt, record.createdBy, record.modifiedAt, record.modifiedBy);
    this.#add({ tableId: record.tableId, id: record.id, kind: 'created', isNew: true, before: null, after: record, touched: new Set(), edited: new Set() });
  }
  trash(tableId: Id<'table'>, id: Id<'record'>): void { this.#draft(tableId, id).kind = 'deleted'; }
  /** `record` comes from the trash with the links it had there. */
  restore(record: StoredRecord): void {
    this.#add({ tableId: record.tableId, id: record.id, kind: 'restored', isNew: false, before: record, after: copyOf(record), touched: new Set(), edited: new Set() });
  }
  /** A field with new settings, already written to the database. The memory takes it over after the COMMIT. */
  replaceField(field: Field): void { this.#schema = withField(this.#schema, field); }

  /** Runs after the recalculation, before anything is final. A check that throws undoes the whole transaction. */
  checkAtEnd(check: () => void): void { this.#checks.push(check); }
  runChecks(): void { for (const check of this.#checks) check(); }

  #add(draft: Draft): void {
    if (this.#drafts.has(draft.id)) throw new Error(`Record ${draft.id} was already changed in this transaction`);
    this.#drafts.set(draft.id, draft);
  }
  #draft(tableId: Id<'table'>, id: Id<'record'>): Draft {
    const known = this.#drafts.get(id);
    if (known?.kind === 'deleted') throw new Error(`Record ${id} is in the trash and cannot be changed`);
    if (known) return known;
    const before = this.#hold.table(tableId)?.get(id);
    if (!before) throw new Error(`Record ${id} does not exist in table ${tableId}`);
    const draft: Draft = { tableId, id, kind: 'updated', isNew: false, before, after: copyOf(before), touched: new Set(), edited: new Set() };
    this.#drafts.set(id, draft);
    return draft;
  }
  #put(draft: Draft, fieldId: Id<'field'>, given: StoredCell): boolean {
    const value = isEmptyCell(given) ? null : given;
    if (sameCell(draft.after.cells[fieldId], value)) return false;
    if (value === null) delete draft.after.cells[fieldId];
    else draft.after.cells[fieldId] = value;
    draft.touched.add(fieldId);
    return true;
  }
  #changeOf(draft: Draft): RecordChange {
    const { tableId, id, kind, before, after } = draft;
    return { tableId, id, kind, before, after, fieldIds: this.#difference(draft) };
  }
  #difference(draft: Draft): Set<Id<'field'>> {
    const { before, after } = draft;
    const fields = before ? [...draft.touched].flatMap((id) => this.#schema.fields.get(id) ?? []) : this.#schema.tables.get(draft.tableId)?.fields ?? [];
    return new Set(fields.filter((field) => !sameCell(before && cellOf(before, field), cellOf(after, field))).map((field) => field.id));
  }
}
/** What reading needs. Outside a transaction a stage without changes shows the base as it is now. */
export type Reading = Pick<Stage, 'db' | 'nowMs' | 'schema' | 'context' | 'record' | 'find' | 'records'>;
/** The same with the way back from a record to those that link to it. */ export type Linking = Reading & Pick<Stage, 'linking'>;
const copyOf = (record: StoredRecord): StoredRecord => ({ ...record, cells: { ...record.cells } });
