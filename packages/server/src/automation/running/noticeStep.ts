import { isId } from '@sharetable/shared';
import type { Id, ReadUser, Step } from '@sharetable/shared';
import { getsIn, tellMessage } from '../../data/notifications/messages.ts';
import type { MessagePart } from '../../data/notifications/messageParts.ts';
import { membersOf, namedPeople } from '../../data/notifications/people.ts';
import { StepFailure } from './failures.ts';
import { piecesOf, written } from './marked.ts';
import { originOf } from './origins.ts';
import type { Doing, Result } from './steps.ts';
import { entriesOf } from './text.ts';
import { evaluate } from './values.ts';

const LONGEST = 10_000;

/** Puts a message into the inbox of people who may open the base, with the result in one transaction. Those with emails get one as they have chosen, from `src/mail`. A test tells nobody and shows who it would be. */
export function notify(step: Extract<Step, { type: 'notify' }>, doing: Doing): Result<'notify'> {
  const { scope, store, run, limits, sending, baseId } = doing;
  const { db, nowMs } = store;
  const shown: Record<string, unknown> = {};
  doing.input = shown;
  if (step.people) shown['people'] = evaluate(step.people, scope);
  const pieces = piecesOf(step.text, scope);
  const text = shown['text'] = written(pieces);
  if (step.recordId) shown['recordId'] = evaluate(step.recordId, scope);

  if (text.trim() === '') throw new StepFailure('The text is empty.');
  if (text.length > LONGEST) throw new StepFailure(`The text has more than ${LONGEST.toLocaleString('en')} characters. Use fewer values.`);
  const wanted = [...step.userIds, ...membersOf(db, step.groupIds), ...entriesOf(shown['people']).map(personIn)];
  const gateOf = store.gatesNow?.();
  const [people, leftOut]: [ReadUser[], ReadUser[]] = [[], []];
  for (const { id, name, isActive } of namedPeople(db, [...new Set(wanted)])) (isActive && gateOf && getsIn(db, gateOf(id), baseId) ? people : leftOut).push({ id, name });
  const record = recordIn(shown['recordId'], doing);
  const output = { sent: !run.isTest, count: people.length, people, leftOut, text, recordId: record?.id ?? null };
  if (run.isTest || people.length === 0) { doing.save({ ...output, sent: false }); return { output: { ...output, sent: false }, saved: true }; }

  const parts = pieces.map((piece): MessagePart => ('typed' in piece ? piece.typed : { text: piece.value, origin: originOf(piece.from, scope, run.definition.steps) }));
  const answer = tellMessage(db, nowMs, limits(), { baseId, automationId: run.automationId, causedBy: run.recordId, parts, record }, people.map(({ id }) => id), () => { doing.save(output); });
  if ('over' in answer) throw new StepFailure(`This automation may notify ${answer.over.limit} people in an hour, and these would be more. Somebody who manages the settings can change that.`);
  sending.told(answer.told);
  return { output, saved: true };
}
function personIn(value: unknown): Id<'user'> {
  const id = typeof value === 'object' && value !== null && 'id' in value ? value.id : value;
  if (!isId('user', id)) throw new StepFailure('“People” has something in it that is no person. Choose a field for people.');
  return id;
}
/** Of this base only. One that is gone by now, or none at all, is no reason to tell nobody: the message then leads to the base. */
function recordIn(value: unknown, { store, baseId }: Doing): { tableId: Id<'table'>; id: Id<'record'> } | null {
  const [first] = entriesOf(value);
  const id = typeof first === 'object' && first !== null && 'id' in first ? first.id : typeof first === 'string' ? first.trim() : null;
  if (!isId('record', id)) return null;
  const look = store.lookAtBase(baseId);
  try { const record = look?.stage.find(id); return record ? { tableId: record.tableId, id: record.id } : null; } finally { look?.release(); }
}
