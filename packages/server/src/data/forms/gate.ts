import type { FieldAccess, Id, Permission } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { FormId } from './find.ts';
import type { Plan } from './plan.ts';

/** Who sends it, without any right. */
export type Asking = Pick<Gate, 'actor' | 'userId' | 'usersInMyGroups' | 'readOnly' | 'cause'>;
const closed = (tableId: Id<'table'>) => ({ tableId, permissions: new Set<Permission>(), fields: new Map<Id<'field'>, FieldAccess>(), recordFilters: [], doorFilter: null });

/**
 * For writing one answer, and for nothing else: one new record in one table, with exactly the fields of the plan. The person may lack the
 * right to a field that isn't asked, because whoever built the form decided its value. Which records and people may be in it was
 * checked by `readAnswers`, so they aren't looked up with the rights of the person again.
 */
export function gateFor(who: Asking, plan: Plan): Gate {
  const fields = new Map<Id<'field'>, FieldAccess>([...plan.questions.map(({ field }) => field.id), ...Object.keys(plan.fixed) as Id<'field'>[]].map((id) => [id, 'editable']));
  const gate: Gate = {
    actor: who.actor, door: { via: 'base' }, through: () => gate, userId: who.userId, usersInMyGroups: who.usersInMyGroups, readOnly: who.readOnly, cause: { ...who.cause, via: 'form' },
    table: (tableId) => (tableId === plan.tableId ? { ...closed(tableId), permissions: new Set<Permission>(['record.create']), fields } : closed(tableId)),
    mayName: () => true, knowsPeople: () => true,
    asLinks: () => ({ recordFilters: null, nameReadable: false }),
  };
  return gate;
}
/** Only for questions: a field that isn't asked answers like one that doesn't exist. */
export const uploadGate = (who: Asking, plan: Plan): Gate => gateFor(who, { ...plan, fixed: {} });
/** Whoever has the link. Nobody in particular, so no condition about a person is ever true. */
export const strangerWith = (formLinkId: Id<'formLink'>, formId: FormId): Asking =>
  ({ actor: { kind: 'formLink', formLinkId, formId }, userId: null, usersInMyGroups: new Set(), readOnly: false, cause: { userId: null, via: 'form' } });
