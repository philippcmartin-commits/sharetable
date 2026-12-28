import type { Id } from '../model/ids.ts';
import type { ReadCell } from '../model/cells.ts';

export type RunStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'stoppedLoop' | 'skippedMissed' | 'interrupted';
/** "running" is only saved for scripts, see decision 004. */
export type StepStatus = 'running' | 'succeeded' | 'failed' | 'skipped' | 'interrupted';

/** Snapshot from the moment the trigger fired. Steps read this as "trigger". */
export interface TriggerData {
  id?: Id<'record'>; url?: string; cells?: Record<Id<'field'>, ReadCell>;
  actingUser?: { id: Id<'user'>; name: string; email: string } | null;
  comment?: { id: Id<'comment'>; text: string; /** null: the comment was imported. */ authorId: Id<'user'> | null; isReply: boolean };
  reaction?: { emoji: string };
  schedule?: { plannedFor: string; startedAt: string; next: string | null };
}

export interface RunSettings {
  /** Links in a chain of automations before it is stopped. */ maxChainLength: number;
  /** Runs per minute of one automation for the same record before it is paused. */ maxRunsPerRecordPerMinute: number;
  /** Different automations at the same time. */ parallelAutomations: number;
  /** After an accepted click the button of the same record takes no other one for this long. */ clickPauseSeconds: number;
  /** People and addresses that one email of an automation may go to. */ mailReceivers: number;
  /** An email to five people counts five times, here and for the whole installation. */ mailsPerAutomationPerHour: number;
  /** Of all automations together, in any 24 hours. 0: automations send none. */ mailsPerDay: number;
  /** Each person who is told counts. */ noticesPerAutomationPerHour: number;
}
export const DEFAULT_RUN_SETTINGS: RunSettings = {
  maxChainLength: 10, maxRunsPerRecordPerMinute: 100, parallelAutomations: 4, clickPauseSeconds: 2,
  mailReceivers: 10, mailsPerAutomationPerHour: 100, mailsPerDay: 500, noticesPerAutomationPerHour: 500,
};

export interface ScriptLimits { seconds: number; memoryMb: number; fetches: number; fetchSeconds: number; recordsPerBatch: number }
export const DEFAULT_SCRIPT_LIMITS: ScriptLimits = { seconds: 180, memoryMb: 512, fetches: 50, fetchSeconds: 30, recordsPerBatch: 50 };
/** Not settings: enough for every script, and small enough that no script fills the server. Characters, except where it says bytes. */
export const SCRIPT_MOST = { requestBytes: 5_000_000, responseBytes: 10_000_000, console: 200_000, output: 1_000_000, recordIds: 100, waitingCalls: 50, /** One message of the runner. */ messageBytes: 12_000_000 };
