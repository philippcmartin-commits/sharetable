import { AppError, phrase } from '@toastable/shared';
import type { BodyOf, Condition, Id, SharedChange, SharedChoices } from '@toastable/shared';
import type { Gate } from '../gate.ts';
import { pageChoices } from '../pages/choices.ts';
import { Eyes } from '../query/eyes.ts';
import { prepareWrite, readWritten } from '../query/read.ts';
import { unknownField } from '../records/values.ts';
import { createRecords, deleteRecords, updateRecords } from '../records/write.ts';
import { closedLink, doorTo, looking, shownTo } from './stranger.ts';
import type { Stranger, StrangerContext, Where } from './stranger.ts';
import type { StoredViewLink } from './rows.ts';

/*
 * What somebody nobody knows can change with a link that allows it (decision 034). What they may do is decided by the gate of the actor `viewLink` and by nothing here:
 * these functions only find the page, write one record and answer with what the page shows of it.
 */
type InTable<K extends 'viewChange' | 'viewCreate' | 'viewDelete'> = Omit<BodyOf<K>, 'secret' | 'pass'>;
/** Longest text, and most entries of a list, as in an answer to a form by link. */
const MOST = { characters: 20_000, entries: 100 };
type Fields = Readonly<Record<Id<'field'>, unknown>>;

/** `count`: called for every try through a link that may change something. It refuses when there were too many. */
type Count = (link: StoredViewLink) => void;
interface Changing { gate: Gate; link: StoredViewLink; where: Where }
/** The link, its page and what may be done there, at this moment. Whoever writes does it at once, without waiting for anything: so no switch can be turned in between. */
function changingNow(context: StrangerContext, stranger: Stranger, { pageId, item }: Where, tableId: Id<'table'>): Changing {
  const where = { pageId, item };
  const { request, link } = looking(context, stranger, pageId);
  const gate = request.gateAt(doorTo(where));
  if (gate.readOnly) throw new AppError('notAllowed', 'With this link you can look, but not change anything');
  if (!gate.table(tableId).permissions.has('record.read')) throw closedLink();
  return { gate, link, where };
}
async function ready(context: StrangerContext, stranger: Stranger, where: Where, tableId: Id<'table'>, count: Count): Promise<void> {
  count(changingNow(context, stranger, where, tableId).link);
  await context.store.memory.ready(tableId);
}
/** Before anything looks at the single entries. */
function needFew(fields: Fields): void {
  for (const [id, value] of Object.entries(fields)) {
    if (typeof value === 'string' && value.length > MOST.characters) throw new AppError('invalidValue', phrase('At most {characters} characters', { characters: String(MOST.characters) }), { path: ['records', 0, 'fields', id] });
    if (Array.isArray(value) && value.length > MOST.entries) throw new AppError('invalidValue', phrase('At most {entries} entries', { entries: String(MOST.entries) }), { path: ['records', 0, 'fields', id] });
  }
}
/** Like a field that never was, by the record as it is before the change (decision 036). A record that isn't there for them gets its answer from the write. */
function needShown({ store }: StrangerContext, gate: Gate, { tableId, recordId, fields }: { tableId: Id<'table'>; recordId: Id<'record'>; fields: Fields }): void {
  const withheld = store.read(tableId, (stage) => {
    const [eyes, record] = [new Eyes(stage, gate), stage.record(tableId, recordId)];
    return record && eyes.row(record) ? eyes.withheld(record) : [];
  });
  refuseWithheld(withheld, fields);
}
function refuseWithheld(withheld: readonly Id<'field'>[], fields: Fields): void {
  const sent = withheld.find((id) => Object.hasOwn(fields, id));
  if (sent) throw unknownField(['records', 0, 'fields', sent]);
}
function answer(context: StrangerContext, stranger: Stranger, now: Changing, tableId: Id<'table'>, id: Id<'record'> | undefined): SharedChange {
  const { records: [record], readAt } = readWritten(context.reads, now.gate, tableId, id ? [id] : [], false);
  return { record: record ? shownTo(stranger, { ...now, tableId }, record) : null, readAt };
}

export async function viewChange(context: StrangerContext, stranger: Stranger, { tableId, recordId, version, fields, convertText, ...where }: InTable<'viewChange'>, count: Count): Promise<SharedChange> {
  await ready(context, stranger, whereIn(where), tableId, count);
  const now = changingNow(context, stranger, whereIn(where), tableId);
  needFew(fields);
  prepareWrite(context.reads, now.gate, tableId, 1, false);
  needShown(context, now.gate, { tableId, recordId, fields });
  const ifRevision = stranger.revisionIn(now.link, recordId, version);
  const { records: [written] } = updateRecords(context.store, now.gate, { tableId, convertText, records: [{ id: recordId, fields, ifRevision }] });
  return answer(context, stranger, now, tableId, written?.id);
}
export async function viewCreate(context: StrangerContext, stranger: Stranger, { tableId, fields, convertText, ...where }: InTable<'viewCreate'>, count: Count): Promise<SharedChange> {
  await ready(context, stranger, whereIn(where), tableId, count);
  const now = changingNow(context, stranger, whereIn(where), tableId);
  needFew(fields);
  prepareWrite(context.reads, now.gate, tableId, 1, false);
  const { records: [written] } = createRecords(context.store, now.gate, { tableId, convertText, records: [{ fields: { ...fromFilter(context, now.gate, tableId), ...fields } }] }, ({ records }, stage) => {
    // What the new record itself hides can't have been filled in by somebody who saw it. This takes the record back.
    const record = records[0] && stage.record(tableId, records[0].id);
    if (record) refuseWithheld(new Eyes(stage, now.gate).withheld(record), fields);
  });
  return answer(context, stranger, now, tableId, written?.id);
}
export async function viewDelete(context: StrangerContext, stranger: Stranger, { tableId, recordId, ...where }: InTable<'viewDelete'>, count: Count): Promise<void> {
  await ready(context, stranger, whereIn(where), tableId, count);
  const now = changingNow(context, stranger, whereIn(where), tableId);
  prepareWrite(context.reads, now.gate, tableId, 0, false);
  deleteRecords(context.store, now.gate, { tableId, ids: [recordId] });
}
export async function viewChoices(context: StrangerContext, stranger: Stranger, { pageId, item, fieldId, search }: Omit<BodyOf<'viewChoices'>, 'secret' | 'pass'>, count: Count): Promise<SharedChoices> {
  const { request, link } = looking(context, stranger, pageId);
  if (request.gateAt(doorTo({ pageId, item })).readOnly) throw new AppError('notAllowed', 'With this link you can look, but not change anything');
  count(link);
  const { choices, more } = await pageChoices({ ...request, budget: context.reads.budget }, { interfaceId: link.interfaceId, pageId, draft: false, item, fieldId, search });
  // That can take a moment. Whoever is shut out in the meantime gets no names any more.
  looking(context, stranger, pageId);
  return { choices, more };
}
const whereIn = ({ pageId, item }: { pageId: Id<'page'>; item?: number | undefined }): Where => ({ pageId, item });

/**
 * A new record has to be one that the page shows. The app fills in what a simple filter asks for, but strangers aren't told the filter. So it is done here, only for
 * fields that they could fill in themselves.
 */
function fromFilter({ store: { memory } }: StrangerContext, gate: Gate, tableId: Id<'table'>): Record<Id<'field'>, unknown> {
  const { doorFilter, fields } = gate.table(tableId);
  if (doorFilter?.match !== 'all') return {};
  const typeOf = (id: Id<'field'>) => memory.schema(memory.baseOf(tableId) as Id<'base'>)?.fields.get(id)?.type;
  const single = (one: Condition): string | number | boolean | null | undefined => (one.operator === 'isEmpty' ? null : one.operator === 'is' && isPlain(one.value) ? one.value : undefined);
  return Object.fromEntries(doorFilter.items.flatMap((one) => {
    const value = 'items' in one || fields.get(one.fieldId) !== 'editable' ? undefined : single(one);
    return value === undefined || 'items' in one ? [] : [[one.fieldId, value !== null && typeOf(one.fieldId) === 'multiSelect' ? [value] : value]];
  }));
}
const isPlain = (value: unknown): value is string | number | boolean => ['string', 'number', 'boolean'].includes(typeof value);
