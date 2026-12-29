import { t } from '@toastable/shared';
import type { ApiRecord, Id, ReadAt } from '@toastable/shared';
import { ApiError, messageOf } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { isBehindPage } from '../api/door.ts';
import { isByLink, mostAtOnce } from '../api/linkDoor.ts';
import { isPassing, patiently } from '../api/patiently.ts';
import { holdPage } from '../state/leaving.ts';
import { describedAs } from '../state/homes.ts';
import { createStore } from '../state/store.ts';
import { batchesOf, countOf, handOn, isEmpty, isSameValue, valuesOf } from './steps.ts';
import type { Entry, Step, Write } from './steps.ts';
import type { TableData } from './TableData.ts';
import { runStep } from './runStep.ts';
import type { Outcome } from './runStep.ts';
import { sureToDelete } from './askDelete.ts';
import { addConflict, addUnsaved, dropUnsaved } from './unsettled.ts';

/** New values by field ID, as the API takes them. `ifRevision`: only if nobody has changed these fields since. */
export interface Edit { id: string; fields: Record<string, unknown>; ifRevision?: number }
interface ChangesState { undo: readonly Entry[]; redo: readonly Entry[]; /** Requests on their way. */ busy: number; /** Cells whose value isn't saved yet: record and field. */ pending: ReadonlySet<string> }
interface EditOptions {
  label?: string; convertText?: boolean; part?: symbol; shown?: (edit: Edit) => Record<string, unknown>;
  /** Another way to save a single edit. `also`: takes back what it did besides, together with the edit. */ send?: Send;
}
export type Send = (edit: Edit) => Promise<ReadAt & { records: ApiRecord[]; also?: Step | undefined }>;

/** A change that the server refused, with the cell it was about. What came before it is saved. */
export class Refused extends Error {
  readonly recordId: string | null; readonly fieldId: string | null; readonly saved: number; readonly total: number;
  constructor(error: unknown, ids: readonly string[], saved: number, { total = ids.length, atOnce = 1 }: { total?: number; /** How many records each request had. */ atOnce?: number } = {}) {
    super(messageOf(error), { cause: error });
    const path = error instanceof ApiError ? error.path : [];
    const isCell = path[0] === 'records' && typeof path[1] === 'number';
    // The path counts within the batch, and batches before it are saved.
    this.recordId = isCell ? ids[Math.floor(saved / atOnce) * atOnce + Number(path[1])] ?? null : null;
    this.fieldId = isCell ? path.find((part) => typeof part === 'string' && part.startsWith('fld')) as string | undefined ?? null : null;
    this.saved = saved; this.total = total;
  }
}
/** What shows the records and wants to hear at once what became of a change. */
type Shown = Pick<TableData, 'take' | 'pretend' | 'confirmed' | 'reopen'>;
interface Here { baseId: string; tableId: string; base: ReturnType<typeof describedAs> }
const MOST_ENTRIES = 100;
export const pendingKey = (recordId: string, fieldId: string): string => `${recordId} ${fieldId}`;

/** Every change of a table's records goes through here: shown at once, saved one after the other, and undone in the same tab. It outlives the screen, see `openChanges.ts`. */
export class Changes {
  readonly state = createStore<ChangesState>({ undo: [], redo: [], busy: 0, pending: new Set() });
  readonly #place: { baseId: Id<'base'>; tableId: Id<'table'> };
  /** What is on the screen. An extension has several lists of a table, and a record of it can be open beside them. Nothing: the table isn't open, but something is still on its way. */
  readonly #shown = new Set<Shown>();
  #isClosed = false;
  /** How many changes of a cell are on their way. */ readonly #waiting = new Map<string, number>();
  #last: Promise<unknown> = Promise.resolve();
  /** Deleted records come back with undo. Not through a page of an interface: the server restores only for those who can open the table. */ readonly canBringBack: boolean;
  readonly #atOnce: number;
  constructor(place: { baseId: Id<'base'>; tableId: Id<'table'> }) { this.#place = place; this.canBringBack = !isBehindPage(place.baseId); this.#atOnce = mostAtOnce(place.baseId); }
  /** Shows changes in these records until the answer is called. */
  attach(data: Shown): () => void { this.#shown.add(data); return () => { this.#shown.delete(data); }; }
  /** Nothing is remembered or asked any more. What is on its way still gets there. */
  close(): void { this.#isClosed = true; this.#shown.clear(); }
  #take(records: readonly ApiRecord[], readAt: number): void { for (const data of this.#shown) data.take(records, readAt); }

  /** `shown`: how the values look until the answer is there. `convertText`: values are text, as from the clipboard. false: it isn't saved, and the person is asked what to do, see `unsettled.ts`. */
  async edit(edits: readonly Edit[], options: EditOptions = {}): Promise<boolean> {
    if (edits.length === 0) return true;
    const { label = t('Edit|change'), convertText = false, part = Symbol(label), shown, send } = options;
    // Now, because later the person can be in another base.
    const here = this.#here();
    const keys = edits.flatMap(({ id, fields }) => Object.keys(fields).map((field) => pendingKey(id, field)));
    dropUnsaved(keys);
    this.#mark(keys, true);
    const releases = shown ? edits.flatMap((edit) => [...this.#shown].map((data) => data.pretend(edit.id, shown(edit)))) : [];
    let error: unknown = null;
    let isAsked = false;
    const saved = new Set<string>();
    await this.#inTurn(async () => {
      // By now the changes before this one are saved.
      const before = await this.#before(edits);
      const done: Write[] = [];
      const add = (batch: readonly Edit[], answers: readonly ApiRecord[]): void => {
        const answered = new Map(answers.map((record) => [record.id, record]));
        for (const { id, fields } of batch) {
          saved.add(id);
          const record = answered.get(id);
          // A record that this change took out of sight is saved too, but there is nothing left to undo it with.
          if (record) done.push({ id, fields: before.get(id) ?? {}, found: valuesOf(record.fields, fields), ifRevision: record.revision });
        }
      };
      for (const batch of batchesOf(edits, this.#atOnce)) {
        try {
          const [first] = batch;
          const answer: Awaited<ReturnType<Send>> = await patiently(() => (send && first ? send(first)
            : call('updateRecords', { params: this.#place, body: { records: batch.map((edit) => ({ ...edit, id: edit.id as Id<'record'> })), convertText } })));
          this.#take(answer.records, answer.readAt);
          if (answer.also) this.#remember(label, answer.also, part);
          add(batch, answer.records);
        } catch (problem) { error = await this.#conflictOf(here, batch, problem, options, add); isAsked = error === null && saved.size === 0; break; }
      }
      this.#remember(label, { kind: 'edit', writes: done }, part);
    }).catch((problem: unknown) => { error = problem; });
    // What was refused goes back to what the server has. What was saved is there by now.
    for (const release of releases) release();
    this.#mark(keys, false);
    if (error === null) return !isAsked;
    const [only] = edits;
    const [fieldId] = Object.keys(only?.fields ?? {});
    const value = fieldId === undefined ? null : only?.fields[fieldId];
    // What somebody wrote is never thrown away, also when the server doesn't want it. Unless something newer for this cell is on its way.
    const isWritten = typeof value === 'string' && value !== '' && !this.#waiting.has(keys[0] ?? '');
    if (only && fieldId && shown && edits.length === 1 && (isPassing(error) || isWritten)) {
      if (!this.#isClosed) addUnsaved({ ...here, key: pendingKey(only.id, fieldId), edit: only, fieldId, label, error, again: () => this.edit(edits, options) });
      return false;
    }
    throw new Refused(error, edits.map(({ id }) => id), saved.size, { atOnce: this.#atOnce });
  }
  /** Answers with the new records in the order asked for. */
  async create(wanted: readonly Record<string, unknown>[], { label = t('New record|change'), convertText = false, part }: { label?: string; convertText?: boolean; part?: symbol } = {}): Promise<ApiRecord[]> {
    const created: ApiRecord[] = [];
    await this.#inTurn(async () => {
      try {
        for (const batch of batchesOf(wanted, this.#atOnce)) {
          const answer = await patiently(() => call('createRecords', { params: this.#place, body: { records: batch.map((fields) => ({ fields })), convertText } }));
          created.push(...answer.records);
        }
      } catch (error) { throw new Refused(error, [], created.length, { total: wanted.length }); } finally { this.#remember(label, { kind: 'remove', ids: created.map(({ id }) => id) }, part); }
    });
    return created;
  }
  /** Copies in the order of these records. `leftOut`: fields of which not everything could come along. */
  async duplicate(ids: readonly string[], label = t('Duplicate|change')): Promise<{ records: ApiRecord[]; leftOut: string[] }> {
    const [records, leftOut] = [[] as ApiRecord[], new Set<string>()];
    await this.#inTurn(async () => {
      try {
        for (const batch of batchesOf(ids, this.#atOnce)) {
          const answer = await patiently(() => call('duplicateRecords', { params: this.#place, body: { ids: batch as Id<'record'>[] } }));
          records.push(...answer.records);
          for (const id of answer.leftOut) leftOut.add(id);
        }
      } catch (error) { throw new Refused(error, [], records.length, { total: ids.length }); } finally { this.#remember(label, { kind: 'remove', ids: records.map(({ id }) => id) }); }
    });
    return { records, leftOut: [...leftOut] };
  }
  /** false: the person was asked, because there is no way back, and said no. */
  async remove(ids: readonly string[], label = t('Delete|change')): Promise<boolean> {
    if (!this.canBringBack && !await sureToDelete(ids.length)) return false;
    await this.#inTurn(async () => {
      const { back, error } = await this.#run([{ kind: 'remove', ids }]);
      for (const step of back) this.#remember(label, step);
      if (error !== null) throw new Refused(error, [], countOf(back), { total: ids.length });
    });
    return true;
  }
  /** Something was saved on another way than through here, for example a file. `before`: what was in these cells. */
  adopt(label: string, { readAt, ...record }: ApiRecord & { readAt: number }, before: Record<string, unknown>, part?: symbol): void {
    this.#take([record], readAt);
    this.#remember(label, { kind: 'edit', writes: [{ id: record.id, fields: before, found: valuesOf(record.fields, before), ifRevision: record.revision }] }, part);
  }
  /** What was undone, or null if there was nothing. `only`: if this is still the last change. Fails if something of it is left, and says how much. */
  undo(only?: Entry): Promise<string | null> { return this.#step('undo', 'redo', only); }
  redo(): Promise<string | null> { return this.#step('redo', 'undo'); }

  /** In turn as a whole, so that pressing the keys twice never takes the same change twice. */
  #step(from: 'undo' | 'redo', to: 'undo' | 'redo', only?: Entry): Promise<string | null> {
    return this.#inTurn(async () => {
      const entry = this.state.get()[from].at(-1);
      if (!entry) return null;
      if (only && only.part !== entry.part) throw new Error(t('Something else was changed since. Undo that first.'));
      const { back, rest, left, error } = await this.#run(entry.steps);
      // What the server didn't get to stays where it was. What it did can be repeated.
      const written = back.flatMap((step) => (step.kind === 'edit' ? step.writes : [])).map(({ id, found, ifRevision }) => ({ id, fields: found, found, ifRevision }));
      this.state.set((state) => {
        const older = handOn(state[from].filter(({ part }) => part !== entry.part), written);
        const others = handOn(state[to], written);
        const last = others.at(-1);
        const isMore = last?.part === entry.part;
        const kept = back.filter((step) => this.#canRepeat(step));
        const done: Entry[] = kept.length > 0 ? [{ ...entry, steps: [...kept, ...(isMore ? last.steps : [])] }] : isMore ? [last] : [];
        return { ...state, [from]: rest.length > 0 ? [...older, { ...entry, steps: rest }] : older, [to]: [...isMore ? others.slice(0, -1) : others, ...done] };
      });
      const [total, done] = [countOf(entry.steps), countOf(back)];
      const isUndo = from === 'undo';
      if (error !== null) {
        if (done === 0) throw error;
        const values = { what: entry.label, done, total, why: messageOf(error) };
        throw new Error(isUndo ? t('"{what}" is only taken back for {done} of {total} records. {why} The rest can still be taken back.', values)
          : t('"{what}" is only done again for {done} of {total} records. {why} The rest can still be done again.', values), { cause: error });
      }
      const [first] = left;
      if (!first) return entry.label;
      const isConflict = first.error instanceof ApiError && first.error.code === 'conflict';
      const why = isConflict ? t('someone else has changed the same cells since') : messageOf(first.error).replace(/\.$/, '');
      const values = { what: entry.label, left: left.length, total, why };
      throw new Error(done > 0 ? (isUndo ? t('"{what}" is taken back, but not for {left} of {total} records: {why}.', values) : t('"{what}" is done again, but not for {left} of {total} records: {why}.', values))
        : isUndo ? t('"{what}" can\'t be taken back: {why}.', { what: entry.label, why }) : t('"{what}" can\'t be done again: {why}.', { what: entry.label, why }), { cause: first.error });
    });
  }
  async #run(steps: readonly Step[]): Promise<Outcome> {
    const all: Outcome = { back: [], rest: [], left: [], error: null };
    for (const [index, step] of steps.entries()) {
      const { back, rest, left, error } = await runStep(this.#place, step, (answer) => { this.#take(answer.records, answer.readAt); });
      all.back.unshift(...back); all.left.push(...left);
      // Those who undo want to see it back at once.
      if (step.kind === 'restore' && !step.tableId && back.length > 0) for (const data of this.#shown) void data.reopen(step.ids[0] as Id<'record'> | undefined);
      if (error !== null) return { ...all, error, rest: [...rest, ...steps.slice(index + 1)] };
    }
    return all;
  }
  /** The values that these edits replace. What isn't on the screen is fetched, a record or only a hidden field, so that undo never empties a cell by mistake. */
  async #before(edits: readonly Edit[]): Promise<Map<string, Record<string, unknown>>> {
    const found = new Map<string, Record<string, unknown>>();
    for (const { id, fields } of edits) {
      const known = [...this.#shown].map((data) => data.confirmed(id)).find((record) => record && Object.keys(fields).every((fieldId) => fieldId in record.fields));
      found.set(id, valuesOf((known ?? await patiently(() => call('readRecord', { params: { ...this.#place, recordId: id } }))).fields, fields));
    }
    return found;
  }
  /** Asks the person if somebody else was faster. Answers with the error if it isn't that, and with null if it is settled. */
  async #conflictOf(here: Here, batch: readonly Edit[], error: unknown, options: EditOptions, add: (batch: readonly Edit[], answers: readonly ApiRecord[]) => void): Promise<unknown> {
    const [only] = batch;
    if (!(error instanceof ApiError) || error.code !== 'conflict' || batch.length !== 1 || only?.ifRevision === undefined) return error;
    const { ifRevision: _old, ...mine } = only;
    const theirs = await call('readRecord', { params: { ...this.#place, recordId: only.id } }).catch(() => undefined);
    if (theirs) this.#take([theirs], theirs.readAt);
    // It is there already: the answer to an earlier try got lost, or both wrote the same.
    if (theirs && Object.entries(only.fields).every(([id, value]) => isSameValue(value, theirs.fields[id]))) add(batch, [theirs]);
    else if (!this.#isClosed) addConflict({ ...here, edit: only, theirs, saveMine: () => this.edit([mine], options) });
    return null;
  }
  #here(): Here { return { ...this.#place, base: describedAs(this.#place.baseId) }; }
  #inTurn<T>(work: () => Promise<T>): Promise<T> {
    this.state.set((state) => ({ ...state, busy: state.busy + 1 }));
    const release = holdPage();
    const next = this.#last.catch(() => {}).then(work).finally(() => { release(); this.state.set((state) => ({ ...state, busy: state.busy - 1 })); });
    this.#last = next;
    return next;
  }
  #canRepeat(step: Step): boolean {
    if (step.kind === 'restore') return this.canBringBack;
    // Whoever may only add something with a link can't take that back.
    return step.kind !== 'remove' || !isByLink(this.#place.baseId) || describedAs(this.#place.baseId)?.tables.some(({ id, permissions }) => id === this.#place.tableId && permissions.includes('record.delete')) === true;
  }
  #remember(label: string, back: Step, part: symbol = Symbol(label)): void {
    if (this.#isClosed || isEmpty(back) || !this.#canRepeat(back)) return;
    this.state.set((state) => {
      const last = state.undo.at(-1);
      const isMore = last?.part === part;
      const entry: Entry = { label, part, steps: [back, ...(isMore ? last.steps : [])] };
      return { ...state, undo: [...isMore ? state.undo.slice(0, -1) : state.undo, entry].slice(-MOST_ENTRIES), redo: [] };
    });
  }
  #mark(keys: readonly string[], isPending: boolean): void {
    for (const key of keys) { const count = (this.#waiting.get(key) ?? 0) + (isPending ? 1 : -1); if (count > 0) this.#waiting.set(key, count); else this.#waiting.delete(key); }
    this.state.set((state) => ({ ...state, pending: new Set(this.#waiting.keys()) }));
  }
}
