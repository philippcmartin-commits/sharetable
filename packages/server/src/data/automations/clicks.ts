import { AppError, phrase } from '@toastable/shared';
import type { ClickState, Id, Permission, RunSettings, Said } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';
import { needButton } from '../records/button.ts';
import { writeAttached } from '../records/attached.ts';
import { openRequest } from '../records/request.ts';
import type { WriteRequest } from '../records/request.ts';
import { visibleRecord } from '../records/update.ts';
import type { RecordStore } from '../records/store.ts';
import { noChange } from '../records/values.ts';
import { storedAutomation } from './stored.ts';

export interface ButtonPlace { baseId: Id<'base'>; tableId: Id<'table'>; recordId: Id<'record'> }
/** A button of a page, as its published settings have it. The gate is the one through this page. */
export interface StartingButton { pageId: Id<'page'>; buttonId: string; automationId: Id<'automation'> }
type Limits = Pick<RunSettings, 'clickPauseSeconds'>;
/** An accepted click. Its run is added when the matcher reads the event. */
interface Clicked { automationId: Id<'automation'>; seq: number }
const refuse = (message: Said): never => { throw new AppError('conflict', message, { path: ['fieldId'] }); };

interface Button { needed: Permission; /** On a page: its ID there, because its condition counts. */ buttonId?: string; placeId: Id<'field'> | Id<'page'>; find(request: WriteRequest): Id<'automation'> | null }
/** Rights, the pause and the event are one transaction, so of two clicks at once only one is accepted. */
function accept(store: RecordStore, gate: Gate, { baseId, tableId, recordId }: ButtonPlace, button: Button, { clickPauseSeconds }: Limits): Clicked {
  const { needed, placeId, buttonId, find } = button;
  const automationId = writeAttached(store, gate, tableId, (stage) => {
    const request = openRequest(stage, gate, tableId, [needed]);
    const record = visibleRecord(request, recordId, ['recordId']);
    if (buttonId !== undefined) needButton(request, record, buttonId);
    const id = startable(stage, baseId, tableId, find(request));
    refuseWhileBusy(stage, recordId, id, clickPauseSeconds * 1000);
    stage.signals.push({ kind: 'buttonClicked', tableId, recordId, subject: { automationId: id, placeId } });
    return id;
  });
  // Nothing else had a turn since the COMMIT.
  return { automationId, seq: lastClick(store.db, recordId, automationId)?.seq ?? 0 };
}
export function click(store: RecordStore, gate: Gate, place: ButtonPlace, fieldId: Id<'field'>, limits: Limits): Clicked {
  const { tableId } = place;
  const find = (request: WriteRequest): Id<'automation'> | null => {
    const field = request.table.fields.find((one) => one.id === fieldId);
    if (field?.type !== 'button' || request.sight.field(tableId, fieldId) === 'hidden') throw new AppError('notFound', 'This button does not exist', { path: ['fieldId'] });
    // A page says for each field whether its readers may use it. A button that is only shown is there to be seen.
    if (gate.door.via === 'page' && request.sight.field(tableId, fieldId) !== 'editable') throw noChange(['fieldId']);
    if (field.options.address) return refuse(phrase('This button opens an address and starts nothing'));
    return field.options.automationId;
  };
  return accept(store, gate, place, { needed: 'record.update', placeId: fieldId, find }, limits);
}
/** Whoever sees the record on the page may click: whoever published the page could change records themselves, and decided what the button does. */
export const clickOnPage = (store: RecordStore, gate: Gate, place: ButtonPlace, { pageId, buttonId, automationId }: StartingButton, limits: Limits): Clicked =>
  accept(store, gate, place, { needed: 'record.read', placeId: pageId, buttonId, find: () => automationId }, limits);
/** The name of the automation stays unsaid: whoever clicks learns nothing about it. */
function startable({ db }: Stage, baseId: Id<'base'>, tableId: Id<'table'>, id: Id<'automation'> | null): Id<'automation'> {
  const isThere = id !== null && prepared(db, 'SELECT 1 FROM automations WHERE id = ? AND base_id = ? AND deleted_at IS NULL').get(id, baseId);
  if (!isThere) return refuse(phrase('This button does not start anything. Choose an automation in its settings'));
  const { state, live } = storedAutomation(db, baseId, id);
  if (state === 'pausedLoop') return refuse(phrase('The automation of this button is paused, because it ran too often. Ask an Owner to look at it'));
  if (state === 'off' || !live) return refuse(phrase('The automation of this button is switched off'));
  const { trigger } = live.definition;
  return trigger.type === 'buttonClicked' && trigger.tableId === tableId ? id : refuse(phrase('The automation of this button does not wait for a click in this table'));
}

/** Of a button on a page. `off`: the automation is there, but at the moment it starts nothing. */
export function buttonState(db: Database, baseId: Id<'base'>, tableId: Id<'table'>, id: Id<'automation'>): 'works' | 'off' | 'none' {
  if (!prepared(db, 'SELECT 1 FROM automations WHERE id = ? AND base_id = ? AND deleted_at IS NULL').get(id, baseId)) return 'none';
  const { state, live } = storedAutomation(db, baseId, id);
  const trigger = live?.definition.trigger;
  if (trigger?.type !== 'buttonClicked' || trigger.tableId !== tableId) return 'none';
  return state === 'off' || state === 'pausedLoop' ? 'off' : 'works';
}

const BUSY = "SELECT 1 FROM runs WHERE automation_id = ? AND status IN ('queued', 'running') AND record_id = ? AND event_seq IS NOT NULL";
/** Also while the click before has not become a run yet. */
function refuseWhileBusy({ db, nowMs }: Stage, recordId: Id<'record'>, automationId: Id<'automation'>, pauseMs: number): void {
  const last = lastClick(db, recordId, automationId);
  const sinceMs = last ? nowMs - last.atMs : Infinity;
  if (last?.isWaiting || prepared(db, BUSY).get(automationId, recordId)) throw new AppError('alreadyRunning', 'This is still running');
  if (sinceMs >= 0 && sinceMs < pauseMs) throw new AppError('alreadyRunning', 'This has just been clicked', { retryAfter: Math.ceil((pauseMs - sinceMs) / 1000) });
}
function lastClick(db: Database, recordId: Id<'record'>, automationId: Id<'automation'>): { seq: number; atMs: number; isWaiting: boolean } | null {
  const row = prepared(db, `SELECT seq, at, after IS NOT NULL AS waiting FROM events WHERE record_id = ? AND kind = 'buttonClicked' AND json_extract(subject, '$.automationId') = ? ORDER BY seq DESC LIMIT 1`).get(recordId, automationId);
  return row ? { seq: Number(row['seq']), atMs: Date.parse(String(row['at'])), isWaiting: row['waiting'] === 1 } : null;
}

/** null: the matcher didn't start it, because the automation has been paused by this click. */
export const runOfClick = (db: Database, { automationId, seq }: Clicked): Id<'run'> | null =>
  (prepared(db, 'SELECT id FROM runs WHERE automation_id = ? AND start_key = ?').get(automationId, `event:${seq}`)?.['id'] ?? null) as Id<'run'> | null;

/** Of an own click only. A run of somebody else and one that something else started are as unknown as one that never was. */
export const clickState = (db: Database, userId: Id<'user'> | null, { baseId, tableId, recordId }: ButtonPlace, runId: Id<'run'>): ClickState =>
  stateOf(userId && prepared(db, `${OWN_CLICK} AND r.record_id = ? AND e.table_id = ?`).get(runId, baseId, userId, recordId, tableId));
/** Only of a click on this page. */
export const pageClickState = (db: Database, userId: Id<'user'> | null, baseId: Id<'base'>, pageId: Id<'page'>, runId: Id<'run'>): ClickState =>
  stateOf(userId && prepared(db, `${OWN_CLICK} AND json_extract(e.subject, '$.placeId') = ?`).get(runId, baseId, userId, pageId));
const OWN_CLICK = "SELECT r.status FROM runs r JOIN events e ON e.seq = r.event_seq WHERE r.id = ? AND e.kind = 'buttonClicked' AND e.base_id = ? AND json_extract(r.cause, '$.userId') = ?";
function stateOf(row: Row | null | undefined): ClickState {
  if (!row) throw new AppError('notFound', 'This click does not exist');
  switch (row['status']) {
    case 'queued': return { status: 'waiting' };
    case 'running': return { status: 'running' };
    case 'succeeded': return { status: 'done' };
    default: return { status: 'failed' };
  }
}
