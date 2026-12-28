import type { Id } from '../model/ids.ts';
import type { FieldType } from '../model/fields.ts';
import type { ReadCell } from '../model/cells.ts';
import type { ScriptLimits } from './runs.ts';

export interface ScriptField { id: Id<'field'>; name: string; description: string; type: FieldType; options: unknown }
export interface ScriptTable {
  id: Id<'table'>; name: string; description: string; /** Address in the app. */ url: string; primaryFieldId: Id<'field'>;
  fields: ScriptField[]; views: { id: Id<'view'>; name: string; type: string; url: string }[];
}
export interface ScriptRecord {
  id: Id<'record'>; name: string; /** Only the fields asked for. An empty one is left out. */ cells: Record<Id<'field'>, ReadCell>;
  /** How cells look as text. Left out where the cell is empty or is that text itself. */ strings: Record<Id<'field'>, string>;
}

/** Sent once, server to runner. Secrets are only those the step names. */
export interface ScriptStart {
  code: string; inputs: Record<string, unknown>; secrets: Record<string, string>;
  base: { id: Id<'base'>; name: string; /** For times whose field has no zone of its own. */ timeZone: string; tables: ScriptTable[]; people: { id: Id<'user'>; name: string }[] };
  limits: ScriptLimits;
}

/** Everything a script can ask for. The server checks and carries out each one; the runner has no other way out. */
export interface ScriptCalls {
  /** The records come in parts before the answer. Without `sorts` in the order of the view, else in the order in which they were made. IDs that are gone are left out. */
  selectRecords: {
    ask: {
      tableId: Id<'table'>; viewId?: Id<'view'>; fieldIds: Id<'field'>[]; /** At most 100. */ recordIds?: Id<'record'>[];
      sorts?: { fieldId: Id<'field'>; direction: 'asc' | 'desc' }[];
    };
    answer: null;
  };
  /** At most `limits.recordsPerBatch`. All or none. */
  createRecords: { ask: { tableId: Id<'table'>; records: Record<Id<'field'>, unknown>[] }; answer: Id<'record'>[] };
  updateRecords: { ask: { tableId: Id<'table'>; records: { id: Id<'record'>; fields: Record<Id<'field'>, unknown> }[] }; answer: null };
  deleteRecords: { ask: { tableId: Id<'table'>; recordIds: Id<'record'>[] }; answer: null };
  fetch: {
    ask: { url: string; method: string; headers: [name: string, value: string][]; bodyBase64: string | null; redirect: 'follow' | 'error' | 'manual' };
    answer: { status: number; statusText: string; /** After redirects. */ url: string; redirected: boolean; headers: [name: string, value: string][]; bodyBase64: string };
  };
}
export type ScriptCallName = keyof ScriptCalls;

/** `line` and `column` belong to the code of the step, from 1. null: not known. */
export interface ScriptError { name: string; message: string; line: number | null; column: number | null }
/** A secret in any of these is made unreadable by the server, so the runner sends them as they are. */
export type FromRunner =
  /** Everything is loaded, `start` can come. */
  | { type: 'ready' }
  | { [N in ScriptCallName]: { type: 'call'; call: number; name: N; ask: ScriptCalls[N]['ask'] } }[ScriptCallName]
  | { type: 'log'; level: 'log' | 'info' | 'warn' | 'error'; text: string }
  | { type: 'output'; key: string; value: unknown }
  | { type: 'done'; error: ScriptError | null };
export type ToRunner =
  | { type: 'start'; start: ScriptStart }
  | { type: 'part'; call: number; records: ScriptRecord[] }
  | { type: 'answer'; call: number; ok: true; answer: unknown }
  | { type: 'answer'; call: number; ok: false; error: { code: string; message: string } };
export const SCRIPT_EXIT_MEMORY = 86;
/**
 * Stands where the runner cut a text: “…” and a sign that nobody sees, because a “…” alone can come from anybody. Whether it is true doesn't matter: the server
 * takes away what stands before it without looking at it, so a wrong one only makes more disappear.
 */
export const SCRIPT_CUT = '…\u2060';
