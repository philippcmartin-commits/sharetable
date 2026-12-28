import { at, isLoose, isTrueAt, listAt, textAt } from '../loose.ts';

/** One step there, or a group of steps. `key`: how others name it. */
export interface NodeThere { key: string; type: string; description: string; inputs: unknown; whole: unknown; nodes: readonly NodeThere[]; branches: readonly BranchThere[] }
interface BranchThere { name: string; description: string; condition: unknown; nodes: readonly NodeThere[] }
export interface AutomationThere { id: string; name: string; description: string; section: string; /** null: it doesn't say. */ isOn: boolean | null; whole: unknown }
interface ConfigThere { trigger: unknown; nodes: readonly NodeThere[]; hasFailureNodes: boolean }

const AUTOMATION_ID = /^wfl[A-Za-z0-9]{14}$/;
const DEEPEST = 20;

/** All automations somewhere in an answer, with the names of the sections they stand in. How the answer is built is written down nowhere, so this looks for what is one. */
export function automationsIn(answer: unknown): AutomationThere[] {
  const found = new Map<string, AutomationThere>();
  const look = (value: unknown, section: string, depth: number): void => {
    if (depth > DEEPEST) return;
    if (Array.isArray(value)) { for (const one of value) look(one, section, depth + 1); return; }
    if (!isLoose(value)) return;
    const id = textAt(value, 'id') ?? textAt(value, 'automationId');
    if (id !== undefined && AUTOMATION_ID.test(id)) {
      // The same one can stand in the list and in its section.
      const known = found.get(id);
      found.set(id, {
        id, name: textAt(value, 'name') ?? known?.name ?? 'Automation', description: textAt(value, 'description') ?? known?.description ?? '', // no text
        section: section || known?.section || '', isOn: isOnIn(value) ?? known?.isOn ?? null, whole: configIn(value) || !known ? value : known.whole,
      });
      return;
    }
    const isSection = Object.values(value).some(Array.isArray) && textAt(value, 'name') !== undefined;
    for (const one of Object.values(value)) look(one, isSection ? textAt(value, 'name') ?? section : section, depth + 1);
  };
  look(answer, '', 0);
  return [...found.values()];
}
function isOnIn(value: unknown): boolean | null {
  for (const key of ['isDeployed', 'isEnabled', 'enabled', 'isOn', 'isLive']) { const is = at(value, key); if (typeof is === 'boolean') return is; }
  const status = textAt(value, 'deploymentStatus') ?? textAt(value, 'deploymentStatus', 'status') ?? textAt(value, 'status');
  return status === undefined ? null : /^(deployed|on|enabled|live|active)$/i.test(status);
}

/** Trigger and steps, wherever the answer has them. null: there are none. */
export function configIn(answer: unknown): ConfigThere | null {
  for (const one of [answer, at(answer, 'automation'), at(answer, 'configuration'), at(answer, 'automation', 'configuration'), at(answer, 'draft')]) {
    const nodes = at(one, 'nodes') ?? at(one, 'actions');
    if (at(one, 'trigger') !== undefined || Array.isArray(nodes)) return { trigger: at(one, 'trigger'), nodes: nodesIn(nodes, 0), hasFailureNodes: listAt(one, 'failureNodes').length > 0 };
  }
  return null;
}
function nodesIn(value: unknown, depth: number): NodeThere[] {
  if (!Array.isArray(value) || depth > DEEPEST) return [];
  return value.map((one: unknown, index): NodeThere => {
    const branches = listAt(one, 'branches');
    return {
      key: textAt(one, 'key') ?? textAt(one, 'id') ?? `${depth}-${index}`, whole: one, inputs: at(one, 'inputs'),
      type: textAt(one, 'type') ?? (branches.length > 0 ? 'conditionalGroup' : Array.isArray(at(one, 'nodes')) ? 'repeatingGroup' : 'unknown'),
      description: textAt(one, 'description') ?? textAt(one, 'name') ?? '', nodes: nodesIn(at(one, 'nodes'), depth + 1),
      branches: branches.map((branch) => ({ name: textAt(branch, 'name') ?? '', description: textAt(branch, 'description') ?? '', condition: at(branch, 'condition'), nodes: nodesIn(at(branch, 'nodes'), depth + 1) })),
    };
  });
}
export const isOtherwise = (condition: unknown): boolean => condition === null || condition === undefined || isTrueAt(condition, 'isElse');
