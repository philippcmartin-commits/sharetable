import type { Actor, Id, Step } from '@sharetable/shared';
import { StepFailure } from './failures.ts';
import type { SharedTurns } from './turns.ts';

export interface ScriptJob {
  step: Extract<Step, { type: 'runScript' }>;
  /** Works out the inputs. What the history shows of them goes through `hide` first, because only the runner knows the secrets. */
  inputs(hide: (value: unknown) => unknown): Record<string, unknown>;
  baseId: Id<'base'>; /** For the gate of everything the script reads and writes. */ actor: Extract<Actor, { kind: 'automation' }>; /** Of the automation, the one that runs. */ version: number;
  /** Somebody stops the run, or the server stops. The script is ended at once. */ signal: AbortSignal;
  /** Breaks shared with all runs. */ turns: SharedTurns;
  /** Right before the script starts. From then on it is never started again by itself. */ begin(): void;
  /** Everything the script has written so far, now and then while it runs. */ onConsole(text: string): void;
}
/** `error`: for people, null if the script went well. */
export interface ScriptResult { outputs: Record<string, unknown>; console: string; error: string | null }
/** Runs the script of a step outside of the server process. Throws `Halt` when the signal ends it. */
export interface ScriptRunner { run(job: ScriptJob): Promise<ScriptResult>; /** When the server stops, after the last run. */ stop?(): Promise<void> }

export const noScripts: ScriptRunner = {
  run(job) { job.inputs((value) => value); return Promise.reject(new StepFailure('Scripts are not switched on in this server.')); },
};
