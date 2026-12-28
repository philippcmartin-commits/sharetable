import { isId, newId } from '@sharetable/shared';
import { isObject } from '../messages.ts';

/**
 * Steps need IDs, because later ones name them. An AI writes any short name, such as "find", and gets real IDs for them here:
 * in the steps themselves and wherever an expression says `from` or `loop`.
 */
export function withStepIds(draft: unknown): { draft: unknown; /** From its name to its ID. Empty: they had IDs. */ stepIds: Record<string, string> } {
  const ids = new Map<string, string>();
  collect(isObject(draft) ? draft['steps'] : undefined, ids);
  return { draft: ids.size === 0 ? draft : renamed(draft, ids), stepIds: Object.fromEntries(ids) };
}
function collect(steps: unknown, ids: Map<string, string>): void {
  if (!Array.isArray(steps)) return;
  for (const step of steps as unknown[]) {
    if (!isObject(step)) continue;
    const { id } = step;
    // The same name twice stays the same ID twice, and the server says what is wrong with that.
    if (typeof id === 'string' && !isId('step', id) && !ids.has(id)) ids.set(id, newId('step'));
    collect(step['steps'], ids);
    if (Array.isArray(step['branches'])) for (const branch of step['branches'] as unknown[]) if (isObject(branch)) collect(branch['steps'], ids);
  }
}
function renamed(value: unknown, ids: ReadonlyMap<string, string>, isStep = false): unknown {
  if (Array.isArray(value)) return value.map((one) => renamed(one, ids, isStep));
  if (!isObject(value)) return value;
  const isName = (key: string): boolean => (key === 'id' && isStep) || (key === 'from' && value['k'] === 'ref') || (key === 'loop' && value['k'] === 'item');
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, isName(key) && typeof one === 'string' ? ids.get(one) ?? one : renamed(one, ids, key === 'steps')]));
}
