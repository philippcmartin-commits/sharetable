import { z } from 'zod';
import { phrase, spoken } from '../language/speech.ts';
import type { Said } from '../language/speech.ts';
import { isShallow } from '../model/depth.ts';
import { idSchema } from '../model/ids.ts';
import type { Id } from '../model/ids.ts';
import { automationDefinitionSchema } from './definition.ts';
import type { AutomationDefinition } from './definition.ts';
import type { Branch, SimpleStep, Step } from './steps.ts';
import type { Trigger } from './triggers.ts';

const TRIGGER_TYPES = [
  'recordCreated', 'recordUpdated', 'recordMatches', 'recordEntersView', 'cellChanged', 'formSubmitted', 'buttonClicked', 'schedule', 'commentCreated', 'reactionAdded',
] as const satisfies readonly Trigger['type'][];
const STEP_TYPES = ['createRecord', 'updateRecord', 'deleteRecord', 'findRecords', 'sortList', 'runScript', 'sendEmail', 'notify', 'conditional', 'repeat'] as const satisfies readonly Step['type'][];

/** Everything but the kind can still be missing. */
type Unfinished<T, Fixed extends PropertyKey> = T extends unknown ? Pick<T, Extract<keyof T, Fixed>> & { [K in Exclude<keyof T, Fixed>]?: T[K] | null | undefined } : never;
export type DraftTrigger = { type: null } | Unfinished<Trigger, 'type'>;
/** `when`: null is "otherwise". Missing: nobody has chosen the conditions yet. */
export type DraftBranch = Partial<Omit<Branch, 'steps'>> & { steps: DraftStep[] };
export type DraftStep = Unfinished<SimpleStep, 'type' | 'id'>
  | { id: Id<'step'>; type: 'conditional'; description?: string | null | undefined; branches: DraftBranch[] }
  | { id: Id<'step'>; type: 'repeat'; description?: string | null | undefined; items?: Extract<Step, { type: 'repeat' }>['items'] | null | undefined; steps: DraftStep[] };
/** What the editor saves after every change. It has the shape of a definition and may have gaps; only a complete one can be published or tested. */
export interface AutomationDraft { trigger: DraftTrigger; steps: DraftStep[] }
export const EMPTY_DRAFT: AutomationDraft = { trigger: { type: null }, steps: [] };

const MAX_DEPTH = 100;
interface StepShape { id: string; type: string; steps?: StepShape[] | undefined; branches?: { steps: StepShape[] }[] | undefined }
const stepShape: z.ZodType<StepShape> = z.lazy(() => z.looseObject({
  id: idSchema('step'), type: z.enum(STEP_TYPES), steps: z.array(stepShape).max(100).optional(), branches: z.array(z.looseObject({ steps: z.array(stepShape).max(100) })).max(50).optional(),
}).refine(({ type, steps, branches }) => (steps !== undefined) === (type === 'repeat') && (branches !== undefined) === (type === 'conditional'), phrase('Only a group has steps inside') as string));
export const automationDraftSchema = z.unknown().refine((draft) => isShallow(draft, MAX_DEPTH), phrase('Nested too deep') as string).pipe(z.strictObject({
  trigger: z.looseObject({ type: z.enum(TRIGGER_TYPES).nullable() }), steps: z.array(stepShape).max(100),
})).transform((draft) => draft as AutomationDraft);

/** Something that has to be put right before the automation can be published. `path`: the setting within the trigger or the step. */
export interface AutomationProblem { /** null: the trigger. */ stepId: Id<'step'> | null; path: (string | number)[]; message: string }

const MISSING: Record<string, Said> = {
  type: phrase('Choose what starts it'), tableId: phrase('Choose a table'), viewId: phrase('Choose a view'), fieldId: phrase('Choose a field'), fieldIds: phrase('Choose at least one field'),
  formId: phrase('Choose a form'), filter: phrase('Add at least one condition'), schedule: phrase('Choose when it runs'), recordId: phrase('Choose which record'), list: phrase('Choose a list'),
  items: phrase('Choose the list to go through'), when: phrase('Add at least one condition'), code: phrase('Write the code'), by: phrase('Choose how'), uniqueBy: phrase('Every field of the key needs a value'),
  to: phrase('Enter who gets the email'), subject: phrase('Enter a subject'), text: phrase('Write the text'), people: phrase('Choose who is told'),
};
/** The definition, or what is still missing. Whether tables and fields exist, only the server knows. */
export function readDraft(draft: AutomationDraft): { definition: AutomationDefinition } | { problems: AutomationProblem[] } {
  const parsed = automationDefinitionSchema.safeParse(draft);
  if (parsed.success) return { definition: parsed.data };
  const problems = parsed.error.issues.map((issue): AutomationProblem => {
    if (issue.code === 'custom' && issue.params && 'stepId' in issue.params) return { stepId: issue.params['stepId'] as Id<'step'> | null, path: [], message: issue.message };
    const { stepId, path } = placeOf(draft, issue.path);
    const setting = path.findLast((part) => typeof part === 'string' && part in MISSING);
    return { stepId, path, message: spoken(MISSING[String(setting)] ?? phrase('This setting is not complete')) };
  });
  // One missing setting can break several rules.
  return { problems: problems.filter((one, index) => problems.findIndex((other) => other.stepId === one.stepId && other.message === one.message && String(other.path) === String(one.path)) === index) };
}
/** Goes down through the groups to the innermost step the path is about. */
function placeOf(draft: AutomationDraft, whole: readonly PropertyKey[]): Pick<AutomationProblem, 'stepId' | 'path'> {
  let stepId: Id<'step'> | null = null;
  let start = 1;
  let value: unknown = draft;
  whole.forEach((part, index) => {
    value = (value as Record<PropertyKey, unknown> | null | undefined)?.[part];
    if (whole[index - 1] === 'steps' && typeof part === 'number') { stepId = (value as DraftStep).id; start = index + 1; }
  });
  return { stepId, path: whole.slice(start).map((part) => (typeof part === 'number' ? part : String(part))) };
}
