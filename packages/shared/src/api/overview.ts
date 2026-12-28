import type { Cause } from '../model/events.ts';
import type { Id } from '../model/ids.ts';
import type { NamedUser } from './comments.ts';

/** What lies in one table or in several together. Everything counts what is in the trash, except `records`. */
export interface OverviewContent {
  /** Without those in the trash. */ records: number; trashed: number;
  /** Bytes of cells and of what formulas, lookups and rollups have worked out. The database file is larger: history, links and indexes. */ dataBytes: number;
  /** Each stored file once, also one that no cell names any more and that the server still keeps. */ files: number; fileBytes: number;
}
/** Who changed something. `user` null: nobody did, and `via` says what it was instead. */
export interface OverviewActor { user: NamedUser | null; via: Cause['via'] }
export interface OverviewActivity {
  /** The last day of `changesPerDay`, like "2026-12-24". */ today: string;
  /** Changed records on each day in the time zone of the base, the oldest first and today last. As many as `days.changes`. */ changesPerDay: number[];
  /** Written in the same days. */ comments: number;
  /** In the last 7 days, whoever changed most first. */ people: (OverviewActor & { changes: number })[];
  /** In `days.runs`, tests too, as the history of runs lists them. */ runs: number; failedRuns: number;
}
interface OverviewTable { id: Id<'table'>; name: string; /** null: still being counted. */ content: OverviewContent | null }
/** Only of a base in which nothing is hidden from the person. What is null is still being counted. */
export interface OverviewBase {
  id: Id<'base'>; name: string; tables: OverviewTable[]; /** Of the tables in the trash. null: there are none that the person could restore. */ trashedTables: { tables: number; content: OverviewContent | null } | null;
  /** Of all of them together. Records of a table in the trash count as in the trash. */ content: OverviewContent | null;
  interfaces: number; /** Switched on. */ automations: number; /** With a role on the base or one of its tables, by themselves or through a group. */ people: number | null;
  activity: OverviewActivity | null; /** null: there was none, or it is still being counted. */ lastChange: (OverviewActor & { at: string }) | null;
}
export interface OverviewWorkspace { id: Id<'workspace'>; name: string; bases: OverviewBase[]; /** Bases that the person can open, but in which something is hidden from them. */ incomplete: number }
/** The whole installation, without a name of anything that the person can't open. */
export interface OverviewServer {
  bases: number; content: OverviewContent | null; /** Bytes on the disk. `files` has exports and snapshots too. */ used: { database: number; files: number };
  disk: { freeBytes: number; totalBytes: number } | null; lastBackup: string | null;
  /** Bases that the person can't open, together. */ closed: { bases: number; content: OverviewContent | null };
}
export interface OverviewAnswer {
  /** When it was counted. null: the first count is still under way. */ countedAt: { content: string | null; activity: string | null };
  /** Something newer is being counted. Ask again in a moment. */ isCounting: boolean;
  /** How many days the numbers go back: 30, or less if the server keeps its history for a shorter time. */ days: { changes: number; runs: number };
  workspaces: OverviewWorkspace[];
  /** Only for whoever manages the settings. */ server?: OverviewServer;
}
