import type { DraftBranch, DraftStep, Expression, Id, Step } from '@sharetable/shared';
import { newId } from '../../api/newId.ts';
import type { StepId } from './tree.ts';
import { everyStep } from './tree.ts';

/** The record a new step is most likely about, see `likelyAt`. */
export interface Likely { tableId: Id<'table'>; recordId: Expression }
export const newBranch = (): DraftBranch => ({ name: '', description: '', steps: [] });
/** With everything that has a sensible beginning. The rest is missing, and the editor says so. */
export function newStep(type: Step['type'], likely: Likely | null = null): DraftStep {
  const head = { id: newId('stp'), description: '' };
  switch (type) {
    case 'createRecord': return { ...head, type, fields: {}, uniqueBy: [], whenExists: 'addOnly' };
    case 'updateRecord': return { ...head, type, ...likely, fields: {} };
    case 'deleteRecord': return { ...head, type };
    case 'findRecords': return { ...head, type, by: { kind: 'conditions', filter: { match: 'all', items: [] } }, limit: 1000 };
    case 'sortList': return { ...head, type, by: [] };
    case 'runScript': return { ...head, type, code: '', inputs: {}, secretNames: [], outputs: [] };
    case 'sendEmail': return { ...head, type, cc: null, replyTo: null };
    case 'notify': return { ...head, type, userIds: [], groupIds: [], people: null, recordId: likely?.recordId ?? null };
    case 'conditional': return { ...head, type, branches: [newBranch()] };
    case 'repeat': return { ...head, type, steps: [] };
  }
}

/** The same steps with IDs of their own. Values that came from one of them come from its copy now; values from other steps stay. */
export function copySteps(steps: readonly DraftStep[]): DraftStep[] {
  const ids = new Map<string, StepId>(everyStep(steps).map(({ id }) => [id, newId('stp')]));
  return withOtherIds(steps, ids) as DraftStep[];
}
export const copyStep = (step: DraftStep): DraftStep => copySteps([step])[0] as DraftStep;
/** An ID can only stand in these three places. Everywhere else the same letters are a text of somebody. */
const PLACES = new Set(['id', 'from', 'loop']);
function withOtherIds(value: unknown, ids: ReadonlyMap<string, StepId>): unknown {
  if (Array.isArray(value)) return value.map((one) => withOtherIds(one, ids));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, PLACES.has(key) && typeof one === 'string' ? ids.get(one) ?? one : withOtherIds(one, ids)]));
}
