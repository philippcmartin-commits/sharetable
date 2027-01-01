import { z } from 'zod';
import type { AutomationDraft, AutomationProblem } from '../automation/draft.ts';
import { automationDraftSchema } from '../automation/draft.ts';
import type { AutomationDefinition } from '../automation/definition.ts';
import type { RunStatus, StepStatus, TriggerData } from '../automation/runs.ts';
import type { Step } from '../automation/steps.ts';
import type { TriggerType } from '../automation/triggers.ts';
import { idSchema } from '../model/ids.ts';
import type { Id } from '../model/ids.ts';
import { nameSchema } from '../model/names.ts';
import type { NamedUser } from './comments.ts';
import type { MailLogEntry, MailProblem } from './mail.ts';
import { phrase } from '../language/speech.ts';

const name = nameSchema(255);
const text = z.string().max(5000);
/** Sections are only names: automations with the same one stand together. */
const section = z.string().trim().max(255);

export const createAutomationSchema = z.strictObject({ name, description: text.default(''), section: section.default(''), draft: automationDraftSchema.optional() });
export const updateAutomationSchema = z.strictObject({
  name: name.optional(), description: text.optional(), section: section.optional(), draft: automationDraftSchema.optional(),
  /** Runs of this automation at the same time. */ parallelRuns: z.int().min(1).max(10).optional(),
  /** With another one the answer is `conflict` and nothing changes. The editor always sends it with a draft. */ ifRevision: z.int().optional(),
});
export const moveAutomationSchema = z.strictObject({ /** null: to the end. */ before: idSchema('automation').nullable(), section: section.optional() });
/** With `stepId` only this step runs, with what the steps before it gave in the run `earlier`. In a repeating group it takes the first item. */
export const testAutomationSchema = z.strictObject({
  recordId: idSchema('record').nullable().default(null), stepId: idSchema('step').nullable().default(null), earlier: idSchema('run').nullable().default(null),
}).refine(({ stepId, earlier }) => stepId !== null || earlier === null, phrase('Only for a single step'));
export const listRunsSchema = z.strictObject({
  automationId: idSchema('automation').optional(), status: z.enum(['all', 'failed', 'running']).default('all'), before: idSchema('run').optional(),
});

export type AutomationState = 'off' | 'on' | 'pausedLoop';
/** A run without what it did. */
export interface RunSummary {
  id: Id<'run'>; automationId: Id<'automation'>; automationName: string; version: number; status: RunStatus;
  isTest: boolean; /** A test of this one step. */ onlyStep: Id<'step'> | null; /** The schedule was missed and this came later. */ late: boolean;
  /** Its name now, if there is still such a record. */ record: { tableId: Id<'table'>; id: Id<'record'>; name: string } | null;
  error: string | null; queuedAt: string; startedAt: string | null; finishedAt: string | null;
}
export interface AutomationSummary {
  id: Id<'automation'>; name: string; description: string; section: string; state: AutomationState; /** Why it is paused. */ stateReason: string;
  trigger: TriggerType | null; /** Tables whose records can start it, by the draft or by what runs. */ tables: Id<'table'>[]; steps: Step['type'][];
  /** null: never published. */ liveVersion: number | null; /** The draft is not what runs. */ hasChanges: boolean;
  /** What keeps the running version from working, for example a deleted field. */ liveProblems: number;
  lastRun: { id: Id<'run'>; status: RunStatus; at: string } | null; /** For a schedule that is on. */ nextAt: string | null;
}
export interface AutomationView extends AutomationSummary {
  revision: number; /** Who made this revision. null: the account is gone. */ changedBy: NamedUser | null; parallelRuns: number; draft: AutomationDraft;
  /** Of the draft. Empty: it can be published. */ problems: AutomationProblem[]; live: AutomationDefinition | null;
  /** Scripts of the draft with a secret that is not shared with this person, who therefore can't change or test them. */ lockedScripts: Id<'step'>[];
}
export interface RunList { runs: RunSummary[]; /** For `before`. null: that was all. */ next: Id<'run'> | null }
/** How the email of a step went to one receiver. `toMe`: whoever tested it asked for it. */
export interface StepMail { address: string | null; name: string | null; isCopy: boolean; toMe: boolean; state: MailLogEntry['state']; at: string; problem: MailProblem | null }
export interface RunStep {
  /** Place in the run, for example "stpA/3/stpB" for the fourth item of a repeating group. */ path: string; stepId: Id<'step'>; status: StepStatus;
  /** The settings with their values filled in. */ input: unknown; output: unknown; error: string | null; /** What a script wrote. */ console: string | null; startedAt: string; finishedAt: string | null;
  /** Only for a step that sends an email. The mail server forgets after 30 days, and so do we. */ mails?: StepMail[];
}
/** `isThere`: false when that automation or its run can't be opened any more. */
interface CausedBy { automationId: Id<'automation'>; name: string; runId: Id<'run'>; depth: number; isThere: boolean }
export interface RunView extends RunSummary {
  trigger: TriggerData; /** Has gaps only where a single step was tested while others were not finished. */ definition: AutomationDraft; steps: RunStep[];
  /** The person whose change or click started it, or the automation that did. */ startedBy: NamedUser | null; causedBy: CausedBy | null;
  /** This run repeats another one. */ rerunOf: Id<'run'> | null;
}
export const mailToMeSchema = z.strictObject({ /** Of the step, as in `RunStep`. */ path: z.string().min(1).max(500) });
export interface RunStarted { runId: Id<'run'> }
/** null: the button started no automation, and what it does is done. */
export interface PageClicked { runId: Id<'run'> | null }
/** For the button that was clicked, until it is over. The person learns nothing else about the run. */
export interface ClickState { status: 'waiting' | 'running' | 'done' | 'failed' }
/** Automations of a base that failed, for its Owners in the inbox. One line for each automation, until it is read. */
export interface AutomationAlert { baseId: Id<'base'>; baseName: string; automationId: Id<'automation'>; name: string; runId: Id<'run'>; error: string; /** Failed runs since it was read. */ count: number; at: string; unread: boolean }
