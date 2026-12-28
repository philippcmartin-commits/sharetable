import type { Id } from '../model/ids.ts';
import type { ReadCell, ReadUser } from '../model/cells.ts';
import type { Block } from '../model/marks.ts';
import type { Step } from './steps.ts';
import type { TriggerType } from './triggers.ts';

export interface OutputRecord { id: Id<'record'>; url: string; cells: Record<Id<'field'>, ReadCell> }

/** `address` null: a person of the app, whose address nobody needs to know. */
export interface MailReceiver { address: string | null; name: string | null }

/** What later steps read from a finished step. Saved as `run_steps.output`. */
export interface StepOutputs {
  /** `created` is false when the unique key found an existing record. */ createRecord: OutputRecord & { created: boolean };
  updateRecord: OutputRecord;
  deleteRecord: { id: Id<'record'> };
  findRecords: { records: OutputRecord[] };
  sortList: { items: unknown[] };
  /** `sent` false: a test, which sends nothing. True: it waits for the mail server, and `RunStep.mails` says what became of it. `body`: the text with its marks. */
  sendEmail: { sent: boolean; count: number; to: MailReceiver[]; cc: MailReceiver[]; replyTo: MailReceiver | null; subject: string; body: Block[] };
  /** `people`: who may open the base, also those who have turned off notifications. `leftOut`: who may not. In a test nobody is told, and `sent` is false. */
  notify: { sent: boolean; count: number; people: ReadUser[]; leftOut: ReadUser[]; text: string; recordId: Id<'record'> | null };
  /** The names the script step declares. */ runScript: Record<string, unknown>;
  repeat: { processed: number };
  conditional: { branch: number | null };
}

const KEYS: { [T in Exclude<Step['type'], 'runScript'>]: readonly (keyof StepOutputs[T])[] } = {
  createRecord: ['id', 'url', 'cells', 'created'], updateRecord: ['id', 'url', 'cells'], deleteRecord: ['id'],
  findRecords: ['records'], sortList: ['items'], sendEmail: ['sent', 'count', 'subject'], notify: ['sent', 'count', 'text'], repeat: ['processed'], conditional: ['branch'],
};
export const outputKeys = (step: Step): readonly string[] =>
  (step.type === 'runScript' ? step.outputs.map((output) => output.name) : KEYS[step.type]);

const RECORD = ['id', 'url', 'cells', 'actingUser'];
export function triggerKeys(type: TriggerType): readonly string[] {
  if (type === 'schedule') return ['schedule'];
  if (type === 'commentCreated') return [...RECORD, 'comment'];
  if (type === 'reactionAdded') return [...RECORD, 'comment', 'reaction'];
  return RECORD;
}
