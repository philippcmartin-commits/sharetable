import type { Actor, Field, Id, RunSettings, Step, StepOutputs } from '@sharetable/shared';
import type { Gate } from '../../data/gate.ts';
import type { StartedRun } from '../../data/automations/progress.ts';
import type { RecordStore } from '../../data/records/store.ts';
import { decide, decided, repeat } from './groups.ts';
import { sortList } from './lists.ts';
import { sendEmail } from './mailStep.ts';
import type { Sending } from './mailStep.ts';
import { notify } from './noticeStep.ts';
import { createRecord, deleteRecord, find, updateRecord } from './records.ts';
import { runScript } from './scriptStep.ts';
import type { ScriptRunner } from './scripts.ts';
import type { SharedTurns } from './turns.ts';
import type { Scope } from './values.ts';

export interface Tools {
  store: RecordStore; createGate(actor: Actor): Gate; /** Where the server is reached, for links to records. */ address(): string;
  scripts: ScriptRunner; sending: Sending; /** Asked each time, because they are settings. */ limits(): RunSettings; turns: SharedTurns; /** For whatever nobody foresaw. */ onError(error: unknown): void;
  /** A run that goes on has something new to show. */ onProgress?: ((run: Pick<StartedRun, 'baseId' | 'automationId' | 'id'>) => void) | undefined;
}
/** One step while it is carried out. */
export interface Doing extends Tools {
  readonly scope: Scope; readonly baseId: Id<'base'>; readonly actor: Extract<Actor, { kind: 'automation' }>; readonly signal: AbortSignal; /** Of the automation. */ readonly version: number;
  readonly run: StartedRun; /** Of the step, as in `run_steps`. */ readonly path: string;
  /** The settings with their values, for the history. Set it before anything can fail. */ input: unknown;
  /** What was done although the step failed. */ partly: unknown; /** What a script wrote. */ console: string | undefined;
  /** Test of this one step: a repeating group takes the first item only. */ readonly onlyFirst: boolean;
  /** Fails if the table is gone. */ mustHaveTable(id: Id<'table'>): void;
  /** The error for something that is gone. */ missing(kind: 'table' | 'field' | 'view', id: string): Error;
  /** Fails if one of them is gone. */ fieldsOf(tableId: Id<'table'>, ids: readonly string[]): Field[];
  /** Saves the result now. Inside the transaction of a write it belongs to that. */ save(output: unknown): void;
  /** Saves that a script begins, so that it is never started twice. */ begin(): void;
  /** Saves what a script has written so far, for people who look at the run right now. */ showConsole(text: string): void;
  /** Runs the steps inside a group. */ walk(steps: readonly Step[], item?: { index: number; value: unknown }): Promise<void>;
}
/** `saved`: the handler has saved the result itself. */
export interface Result<T extends Step['type']> { output: StepOutputs[T]; saved?: true }
interface Handler<T extends Step['type']> {
  /** For the history, in front of a message. */ label: string;
  run(step: Extract<Step, { type: T }>, doing: Doing): Promise<Result<T>> | Result<T>;
  /** After a restart, for a step whose result is saved although there was more to do. */ goOn?(step: Extract<Step, { type: T }>, doing: Doing, output: StepOutputs[T]): Promise<void>;
}

/** What each step does. A new one is one more entry. */
export const STEPS: { [T in Step['type']]: Handler<T> } = {
  createRecord: { label: 'Create a record', run: createRecord },
  updateRecord: { label: 'Change a record', run: updateRecord },
  deleteRecord: { label: 'Delete a record', run: deleteRecord },
  findRecords: { label: 'Find records', run: find },
  sortList: { label: 'Sort a list', run: sortList },
  runScript: { label: 'Run a script', run: runScript },
  sendEmail: { label: 'Send an email', run: sendEmail },
  notify: { label: 'Notify people', run: notify },
  conditional: { label: 'Only if', run: decide, goOn: decided },
  repeat: { label: 'Repeat for each', run: repeat },
};
