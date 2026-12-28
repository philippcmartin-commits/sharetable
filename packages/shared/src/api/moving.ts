import { z } from 'zod';
import type { Id } from '../model/ids.ts';
import { nameSchema } from '../model/names.ts';
import type { LeftOut } from '../moving/leftOut.ts';
import type { Counted } from '../moving/parcel.ts';
import type { NamedUser } from './comments.ts';

const name = nameSchema(255);
export const takeSnapshotSchema = z.strictObject({ name });
/** Without a name the new base has the old one with the day of the snapshot. */
export const restoreSnapshotSchema = z.strictObject({ name: name.optional() });

/** Without a name: "Projects copy". */
export const duplicateBaseSchema = z.strictObject({ name: name.optional(), withRecords: z.boolean().default(true) });

/** `person`: never removed by itself. `daily`: once a day if something changed. `purge`: before something was deleted for good. */
export type SnapshotReason = 'person' | 'daily' | 'purge';
export interface SnapshotSummary {
  id: Id<'snapshot'>; name: string; reason: SnapshotReason; /** null: taken by itself, or by somebody whose account is gone. */ takenBy: NamedUser | null;
  takenAt: string; /** Bytes in the storage, without the files it refers to. */ size: number; tables: number; records: number; /** How many files it keeps from being removed. */ files: number;
}

/** `restore`: a new base next to an old one, from a snapshot or from how it is now. `export`: a base as a parcel in a ZIP file, which `readPackedBase` hands out. `table`: a copy of one table inside its base. */
export type MoveKind = 'snapshot' | 'restore' | 'import' | 'export' | 'table';
/** `waiting`: one at a time in a workspace, and two in the installation. */
export type MoveStatus = 'waiting' | 'running' | 'ready' | 'failed' | 'stopped';
export type MovePhase = 'reading' | 'tables' | 'records' | 'links' | 'results' | 'views' | 'comparing';
/** `broken`: the parcel or the snapshot can't be read. `noSpace`: the storage is full. `tooLarge`: more than one ZIP file can hold. `changed`: a right or the place is gone meanwhile. `refused`: the other program did not
 * take the key, or it has no right to read this. `gone`: the other program has no such base or table, or doesn't show it to this key. `ownNetwork`: nobody has opened this server in the own network to imports.
 * `unreachable`: the other program did not answer for a long time. */
export type MoveProblem = 'broken' | 'noSpace' | 'tooLarge' | 'changed' | 'refused' | 'gone' | 'ownNetwork' | 'unreachable' | 'serverError';
/** Work that goes on after the answer. Only the person who started it sees it. */
export interface MoveState {
  id: Id<'move'>; kind: MoveKind; workspaceId: Id<'workspace'>; /** Of the snapshot, the new base or the new table. */ name: string; status: MoveStatus;
  /** null: not running. */ phase: MovePhase | null; /** Records of this phase. `total` 0: nobody knows yet. */ done: number; total: number;
  /** Only when `failed`. */ problem: MoveProblem | null;
  /** The base it was taken of or gets the new table, or the new one once it is ready. Until then nobody can open that. */ baseId: Id<'base'> | null;
  /** Of a snapshot that is ready. */ snapshotId: Id<'snapshot'> | null;
  /** The new table, once it is ready. */ tableId: Id<'table'> | null;
  startedAt: string; finishedAt: string | null;
}

/** Results of one field, worked out here and shown by the other program. */
export interface ComparedField {
  tableId: Id<'table'>; fieldId: Id<'field'>; /** "Projects / Total" */ where: string; /** How many were compared. */ records: number;
  /** Another value. */ different: number; /** The same number apart from rounding. */ rounded: number; /** The same day, time or yes and no, written in another way. */ otherForm: number;
  /** Of those that are different. */ examples: { recordId: Id<'record'>; there: string; here: string }[];
}
/** What came along and what didn't. Kept with the new base. */
export interface ArrivalReport {
  from: { program: string; id: string | null; readAt: string }; arrivedAt: string;
  /** `there`: what the other program had, as far as whoever read it knew, and otherwise what the parcel has. */ counts: { what: Counted; there: number; here: number }[];
  compared: ComparedField[];
  /** Names of secrets that scripts use. They never come along. */ secrets: string[];
  left: LeftOut[]; /** Kinds of things beyond the limit of the list. */ more: number;
}
