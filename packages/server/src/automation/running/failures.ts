import { AppError, isId } from '@sharetable/shared';
import type { Field, Id } from '@sharetable/shared';
import { lastNameOf } from '../../data/automations/outputs.ts';
import type { RecordStore } from '../../data/records/store.ts';

/** Ends the run. The message is for people: what went wrong and what they can do. */
export class StepFailure extends Error {}

/** Something a step needs is in the trash or gone for good. */
export function missing(store: RecordStore, kind: 'table' | 'field' | 'view', id: string): StepFailure {
  const name = lastNameOf(store, kind, id);
  // A view can also have become the personal one of somebody.
  const was = kind === 'view' ? 'was deleted or belongs to one person now' : 'was deleted';
  return new StepFailure(`${name === null ? `A ${kind} this step uses` : `The ${kind} “${name}”`} ${was}. Restore it or choose another one in this step.`);
}

const UNEXPECTED = 'Something went wrong in the program itself. The details are in the log of the server.';
/** What the history says. `internal`: nobody foresaw this, so the log needs the details. */
export function explain(error: unknown, fieldOf: (id: Id<'field'>) => Field | undefined): { message: string; internal: boolean } {
  if (error instanceof StepFailure) return { message: error.message, internal: false };
  if (!(error instanceof AppError) || error.code === 'serverError') return { message: UNEXPECTED, internal: true };
  const id = error.path?.findLast((part) => isId('field', part));
  const field = id === undefined ? undefined : fieldOf(id as Id<'field'>);
  // The file is there, but it belongs to the cell it was uploaded to.
  const text = field?.type === 'attachment' && error.code === 'notFound' ? 'A file cannot be copied from another record yet.' : error.message;
  return { message: `${field ? `Field “${field.name}”: ` : ''}${text}${/[.!?]$/.test(text) ? '' : '.'}`, internal: false };
}

/** A step inside has failed and is written down already. The message names it. */
export class StepOver extends Error {}
/** The run ends here without a failure: somebody has stopped it, or the server is being stopped. */
export class Halt extends Error {
  /** Only if it was decided before the server stopped and the run went on. */ readonly by: 'person' | undefined;
  constructor(by?: 'person') { super(); this.by = by; }
}
