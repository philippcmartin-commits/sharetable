import { compileAnswers, isGroup } from '@sharetable/shared';
import type { AnswerContext, Condition, Field, FilterGroup, Id, StoredCell } from '@sharetable/shared';
import type { Reading } from '../memory/stage.ts';

/** What is known of a field before anybody has answered: its value, that nothing is ever true of it, or that somebody will be asked. */
type Known = { cell: StoredCell } | 'gone' | 'asked';
interface Facts { known(id: Id<'field'>): Known; /** Whether a linked record can be chosen at all. */ mayChoose(fieldId: Id<'field'>, recordId: string): boolean }

/** Conditions are worked out with what is known at the moment of the request. */
export const answerContext = ({ context, nowMs }: Pick<Reading, 'context' | 'nowMs'>): AnswerContext => ({ ...context, nowMs });

/**
 * Works out what doesn't depend on an answer. What is left names only questions that are asked, so nobody who fills in the form learns
 * that there is anything else.
 */
export function reduced(stage: Pick<Reading, 'context' | 'nowMs' | 'schema'>, filter: FilterGroup, facts: Facts): FilterGroup | boolean {
  const isAll = filter.match === 'all';
  const items: FilterGroup['items'] = [];
  for (const item of filter.items) {
    const left = isGroup(item) ? reduced(stage, item, facts) : reducedCondition(stage, item, facts);
    // One false decides "all of", one true decides "any of".
    if (left === !isAll) return left;
    if (typeof left !== 'boolean') items.push(left);
  }
  return items.length > 0 ? { match: filter.match, items } : isAll;
}
function reducedCondition(stage: Pick<Reading, 'context' | 'nowMs' | 'schema'>, condition: Condition, facts: Facts): Condition | boolean {
  const known = facts.known(condition.fieldId);
  if (known === 'gone') return false;
  if (known === 'asked') return withoutUnknownRecords(stage.schema.fields.get(condition.fieldId), condition, facts);
  return compileAnswers({ match: 'all', items: [condition] }, answerContext(stage))({ [condition.fieldId]: known.cell });
}
/** A record that nobody can choose is no answer. Its ID would only tell that there is such a record. */
function withoutUnknownRecords(field: Field | undefined, condition: Condition, { mayChoose }: Facts): Condition | boolean {
  if (field?.type !== 'link' || !Array.isArray(condition.value)) return condition;
  const value = condition.value.filter((id) => mayChoose(field.id, id));
  if (value.length === condition.value.length) return condition;
  if (condition.operator === 'hasAnyOf') return value.length > 0 && { ...condition, value };
  if (condition.operator === 'hasNoneOf') return value.length === 0 || { ...condition, value };
  return false;
}
