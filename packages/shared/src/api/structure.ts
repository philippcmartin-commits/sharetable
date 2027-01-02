import type { FieldDefault } from '../model/fieldDefaults.ts';
import type { Field } from '../model/fields.ts';
import type { Id } from '../model/ids.ts';
import type { BaseLook } from '../model/looks.ts';
import type { ResultType } from '../model/operators.ts';
import type { ViewConfig } from '../model/views.ts';
import type { SyncedTable } from './syncs.ts';
import type { ScopedPermission } from '../access/permissions.ts';
import type { ExtensionPlaceSummary } from './extensions.ts';

/** What the routes for workspaces, bases, tables, fields and views answer. Always as the asking person may see it. */
export interface WorkspaceSummary {
  id: Id<'workspace'>; /** Empty for someone who only has interfaces in it. */ name: string; permissions: ScopedPermission[];
  bases: {
    id: Id<'base'>; /** Empty with `onlyInterfaces`. */ name: string; /** Never with `onlyInterfaces`. */ look?: BaseLook; /** The person manages access here, so the overview has something to say about it. */ manages?: true;
    /** The person has interfaces of this base and nothing else. Everything about the base is closed but the list of its interfaces. */ onlyInterfaces?: true;
  }[];
}
/** Where somebody can jump to, with nothing but names. Views are left out: a base can have thousands. */
export interface Destinations { bases: { id: Id<'base'>; tables: { id: Id<'table'>; name: string }[]; interfaces: { id: Id<'interface'>; name: string }[] }[] }
export interface BaseDescription {
  id: Id<'base'>; name: string; look?: BaseLook; timeZone: string; workspaceId: Id<'workspace'>; permissions: ScopedPermission[]; tables: TableDescription[];
  /** Beside the tables. Missing: there are none, or the person has a role on single tables only. */ extensions?: ExtensionPlaceSummary[];
  /** The person manages access and nothing in here is hidden from them, so the routes for snapshots are open. */ whole?: true;
  /** Only for them: this base was restored or moved in, and `readArrivalReport` says what came along. */ arrived?: true;
}
export interface TableDescription {
  id: Id<'table'>; name: string; description: string; permissions: ScopedPermission[];
  /** null: the person can't read it. */ primaryFieldId: Id<'field'> | null;
  fields: FieldDescription[]; views: ViewDescription[];
  /** This table is the copy of one in another base (decision 020). */ sync?: SyncedTable;
}
/** Formulas have names instead of IDs. `incomplete`: something this person can't see was left out of the options. */
export type FieldDescription = Field & {
  access: 'readOnly' | 'editable'; incomplete?: true;
  /** Only for a lookup whose own field this person can't read here: type and look of the values. */ shows?: Field;
  /** What new records begin with. Only for people who may change the table, and never through a page. */ default?: FieldDefault;
  /** Send it back as `ifRevision`. */ revision: string };
export interface ViewDescription {
  id: Id<'view'>; name: string; personal: boolean; locked: boolean; /** Send it back as `ifRevision`. */ revision: string;
  /**
   * `partial`: works, but conditions on fields the person can't see are left out here. `blocked`: needs such a field and nobody allowed that.
   * `broken`: its settings can't be read any more, and `config` is null. All three can't be saved by this person.
   */
  state: 'complete' | 'partial' | 'blocked' | 'broken'; config: ViewConfig | null;
}

/** For whoever made the change: what others may learn by it. */
export interface Warnings { warnings: string[] }
export interface SavedField extends Warnings { id: Id<'field'> }
export interface CreatedTable extends Warnings { id: Id<'table'>; fieldIds: Id<'field'>[]; viewId: Id<'view'> }
/** A cell that loses something when a field changes. */
export interface CellProblem { recordId: Id<'record'>; message: string }
/** `problem`: null when a field with this formula could be made now. `at`: the first wrong character, counted from 0. */
export interface FormulaCheck { result: ResultType | null; problem: { message: string; at: number | null } | null }
/** `problems`: the first cells that lose something, and how many there are in total. `loses`: saving it needs `acceptLoss`. */
export interface FieldUpdate extends Warnings { problems: CellProblem[]; problemCount: number; loses: boolean }

export interface TrashItem {
  id: string; kind: 'table' | 'field' | 'view' | 'record' | 'automation' | 'interface' | 'page' | 'extensionPlace'; /** Empty for a record whose name the person can't read. */ name: string;
  /** null for what is not part of a table. */ tableId: Id<'table'> | null; deletedAt: string;
}
export interface TrashedPlace { id: Id<'workspace'> | Id<'base'>; kind: 'workspace' | 'base'; name: string; deletedAt: string }
export interface RestoreAnswer {
  /** The name can have changed, because it was taken in the meantime. */ name: string;
  /** Cells that take one link and were used otherwise in the meantime. */ emptiedLinks: { recordId: Id<'record'>; fieldId: Id<'field'> }[];
  /** What others may learn now that it is back. */ warnings: string[];
}
