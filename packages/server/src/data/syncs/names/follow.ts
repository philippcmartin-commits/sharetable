import type { Cause, Field, Id, StoredRecord } from '@sharetable/shared';
import { cellOf } from '../../cells/context.ts';
import type { BaseSchema, LinkField } from '../../memory/schema.ts';
import type { Reading, Stage } from '../../memory/stage.ts';
import { emptyRecord } from '../../records/create.ts';
import { defaultCell } from '../../records/defaults.ts';
import { linkedIds, reverseOf, setLinks } from '../../records/links.ts';
import type { RecordStore } from '../../records/store.ts';
import { coupleOf } from '../compare.ts';
import type { Couple } from '../compare.ts';
import { limitsOf } from '../limits.ts';
import { writeLog } from '../log.ts';
import type { LogLine } from '../log.ts';
import type { Sync } from '../rows.ts';
import { askNames, keepName, recordsNamed } from './list.ts';
import { cutName, nameKey } from './nameKey.ts';
import { readNameLinks, readTarget, removeNameLink, saveNameLink, saveTarget, twinOf } from './rows.ts';
import type { NameLink, NamesRule } from './rows.ts';

type RecordId = Id<'record'>;
interface Parts { rule: NamesRule; link: LinkField; from: LinkField }
/** null: the link is no longer what the rule says, or the names are real links or gone, so it doesn't follow any more. 'wait': something of it is in the trash. */
export function partsOf(sync: Sync, rule: NamesRule, source: BaseSchema, copy: BaseSchema): Parts | 'wait' | null {
  const names = sync.fields.find(({ copyId }) => copyId === rule.namesId);
  if (names?.how !== 'names') return null;
  const [link, from] = [copy.fields.get(rule.fieldId), source.fields.get(names.sourceId)];
  if (link && (link.type !== 'link' || link.options.tableId !== rule.tableId)) return null;
  if (!link || !copy.tables.has(rule.tableId) || from?.type !== 'link') return 'wait';
  return { rule, link, from };
}
/** New names only go where people type names, and never into another copy: from there they could reach the source of that one. */
export const canName = (db: Reading['db'], field: Field | undefined): field is Field => (field?.type === 'text' || field?.type === 'longText') && limitsOf(db, field.tableId) === null;

/**
 * Brings the own links of these records to what the names in the source say, in one transaction with the notes about it. Only ever writes into the base of the
 * copy. Rights are not asked here; the round has done that. Twice the same does nothing the second time.
 */
export function followNames(store: RecordStore, sync: Sync, couples: readonly Couple[], cause: Cause): void {
  if (sync.names.length === 0 || couples.length === 0) return;
  const look = store.lookAtBase(sync.source.baseId);
  if (!look) return;
  try {
    store.transaction(sync.copy.baseId, cause, (stage) => {
      const lines: LogLine[] = [];
      for (const rule of sync.names) {
        const parts = partsOf(sync, rule, look.stage.schema, stage.schema);
        if (parts === null || parts === 'wait') continue;
        const following = new Following(stage, look.stage, parts, lines, { syncId: sync.id, cause });
        for (const couple of couples) following.follow(sync, couple);
      }
      return lines;
    }, (lines, stage) => { writeLog(stage.db, sync.id, stage.now, lines); });
  } finally { look.release(); }
}

class Following {
  readonly #stage: Stage;
  readonly #source: Reading;
  readonly #parts: Parts;
  readonly #lines: LogLine[];
  readonly #for: { syncId: Id<'sync'>; cause: Cause };
  /** What names the records there, if new ones can be made. */ readonly #naming: Field | null;
  constructor(stage: Stage, source: Reading, parts: Parts, lines: LogLine[], work: { syncId: Id<'sync'>; cause: Cause }) {
    this.#stage = stage; this.#source = source; this.#parts = parts; this.#lines = lines; this.#for = work;
    const first = stage.schema.fields.get(stage.schema.tables.get(parts.rule.tableId)?.primaryFieldId ?? '' as Id<'field'>);
    this.#naming = canName(stage.db, first) ? first : null;
  }

  follow(sync: Sync, asked: Couple): void {
    const { db } = this.#stage;
    const { pair } = asked.sourceId ? coupleOf(db, sync, 'source', asked.sourceId) : coupleOf(db, sync, 'copy', asked.copyId!);
    const [from, record] = pair && !pair.gone ? [this.#source.record(sync.source.tableId, pair.sourceId), this.#stage.record(sync.copy.tableId, pair.copyId)] : [];
    if (from && record) this.#bring(record, this.#namesIn(from));
  }
  /** The records that the source links to, with their names. One without a name says nothing. */
  #namesIn(from: StoredRecord): Map<RecordId, string> {
    const ids = (cellOf(from, this.#parts.from) ?? []) as RecordId[];
    return new Map(ids.map((id) => [id, cutName(this.#source.context.linkName(id))] as const).filter(([, name]) => name !== ''));
  }

  #bring({ id }: StoredRecord, wanted: ReadonlyMap<RecordId, string>): void {
    const { rule, link } = this.#parts;
    const { db } = this.#stage;
    const now = linkedIds(this.#stage, link, id);
    const known = readNameLinks(db, rule.fieldId, id);
    let next = [...now];
    const isHeld = (target: RecordId): boolean => [...known.values()].some((one) => one.targetId === target && one.mark !== 'removed');
    const letGo = ({ targetId, mark }: NameLink): void => { if (mark === 'own' && targetId && !isHeld(targetId)) next = next.filter((one) => one !== targetId); };
    const note = (source: RecordId, one: NameLink): void => { known.set(source, one); saveNameLink(db, rule.fieldId, id, source, one); };
    // First, whether people took a link away. Nothing has changed yet.
    for (const [source, one] of known) if (one.targetId && one.mark !== 'removed' && !now.includes(one.targetId) && this.#isLive(one.targetId)) note(source, { ...one, mark: 'removed' });
    for (const [source, one] of [...known]) {
      if (wanted.has(source)) continue;
      known.delete(source);
      removeNameLink(db, rule.fieldId, id, source);
      letGo(one);
    }
    for (const [source, name] of wanted) {
      const before = known.get(source);
      const target = this.#targetOf(source, name, id);
      // Taken away by somebody. That holds whatever record the name stands for by now.
      if (before?.mark === 'removed') { note(source, { targetId: target, mark: 'removed' }); continue; }
      if (before?.targetId && (!target || target === before.targetId)) continue;
      if (before) { known.delete(source); letGo(before); }
      const twin = target && [...known.values()].find((one) => one.targetId === target);
      const hasRoom = !link.options.single || next.length === 0 || (target !== null && next.includes(target));
      const isTaken = target !== null && !next.includes(target) && this.#isTaken(target, id);
      if (isTaken && before?.mark !== 'taken') this.#lines.push({ kind: 'namesTaken', copyId: id, fieldId: rule.fieldId });
      if (!target || !hasRoom || isTaken) { note(source, { targetId: null, mark: isTaken ? 'taken' : 'own' }); continue; }
      note(source, { targetId: target, mark: twin ? twin.mark : next.includes(target) ? 'before' : 'own' });
      if (!next.includes(target) && twin?.mark !== 'removed') next.push(target);
    }
    if (next.length !== now.length || next.some((one, index) => one !== now[index])) setLinks(this.#stage, link, id, next);
  }

  /** The record here that one of the source stands for. `inRecord`: where the name is, for the log. */
  #targetOf(source: RecordId, name: string, inRecord: RecordId): RecordId | null {
    const { rule } = this.#parts;
    const { db } = this.#stage;
    const known = readTarget(db, rule.fieldId, source);
    const save = (target: Partial<NonNullable<typeof known>>): void => { saveTarget(db, rule.fieldId, source, { name, targetId: null, made: false, closed: known?.closed ?? false, shared: false, ...target }); };
    if (known?.targetId) {
      const record = this.#stage.record(rule.tableId, known.targetId);
      if (record && known.name === name) return record.id;
      const twin = record ? twinOf(db, rule.fieldId, source, known) : null;
      if (record && twin === null) {
        const isOurs = known.made && this.#naming !== null && nameKey(this.#stage, record) === known.name;
        if (isOurs) this.#name(record.id, name, known.name);
        save({ targetId: record.id, made: known.made });
        return record.id;
      }
      // Two of the source had the same name and stood for one record. It stays with the other one.
      if (twin && known.made) { const other = readTarget(db, rule.fieldId, twin); if (other) saveTarget(db, rule.fieldId, twin, { ...other, made: true }); }
      if (!record) known.closed = true;
    }
    const [found, another] = recordsNamed(this.#stage, this.#for.syncId, rule.tableId, name);
    if (found && !another) { save({ targetId: found, closed: false }); return found; }
    if (another) {
      if (!known?.shared) this.#lines.push({ kind: 'namesShared', copyId: inRecord, fieldId: rule.fieldId });
      save({ shared: true });
      return null;
    }
    // A new name is a new question, also for one whose record somebody deleted here.
    const isClosed = known?.closed === true && known.name === name;
    if (!rule.makes || !this.#naming || isClosed) { save({ closed: isClosed }); return null; }
    const made = this.#make(name);
    save({ targetId: made, made: true, closed: false });
    return made;
  }
  #isLive(id: RecordId): boolean { return this.#stage.record(this.#parts.rule.tableId, id) !== undefined; }
  /** The record there takes only one link, and another record has it. Whoever made that link keeps it. */
  #isTaken(target: RecordId, id: RecordId): boolean {
    const reverse = reverseOf(this.#stage, this.#parts.link);
    return reverse?.options.single === true && linkedIds(this.#stage, reverse, target).some((one) => one !== id);
  }

  #make(name: string): RecordId {
    const { tableId } = this.#parts.rule;
    const record = emptyRecord(this.#stage, tableId, null);
    for (const field of this.#stage.schema.tables.get(tableId)?.fields ?? []) {
      const cell = field.id === this.#naming?.id ? null : defaultCell(this.#stage, field, this.#stage.schema.defaults.get(field.id), null);
      if (cell !== null) this.#stage.setCell(tableId, record.id, field.id, cell, true);
    }
    this.#name(record.id, name);
    return record.id;
  }
  /** The next name that is looked for in the same piece has to find it, and so do records that have been waiting for one of the two names. */
  #name(id: RecordId, name: string, before = ''): void {
    const { tableId } = this.#parts.rule;
    const { syncId, cause } = this.#for;
    this.#stage.setCell(tableId, id, this.#naming!.id, name, true);
    keepName(this.#stage.db, syncId, tableId, id, name);
    askNames(this.#stage.db, syncId, tableId, { names: [before, name] }, cause);
  }
}
