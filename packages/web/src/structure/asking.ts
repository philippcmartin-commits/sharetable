import type { FieldDescription, Id, TableDescription, ViewDescription } from '@toastable/shared';
import type { Linking } from '../syncs/linking/items.ts';

/** Which question about the structure of the open base is on the screen. `onSaved` runs when the base is loaded again. */
export type Asking =
  | { kind: 'field'; table: TableDescription; /** null: a new one. */ field: FieldDescription | null; onSaved?: (id: Id<'field'>) => void }
  | { kind: 'describeField'; table: TableDescription; field: FieldDescription }
  | { kind: 'deleteField'; table: TableDescription; field: FieldDescription; onSaved?: (id: Id<'field'>) => void }
  /** Links in a table that is a copy. */ | { kind: 'linking'; table: TableDescription; field: FieldDescription; what: Linking; onSaved: (id: Id<'field'>) => void }
  | { kind: 'newTable' } /** A table that is kept up to date from another base. */ | { kind: 'newSync' }
  /** From a CSV file. null: into a new table. */ | { kind: 'import'; table: TableDescription | null }
  | { kind: 'table' | 'duplicateTable' | 'deleteTable' | 'newView'; table: TableDescription }
  | { kind: 'renameView'; table: TableDescription; view: ViewDescription }
  /** Only asked when something needs the view: `warnings` says what. */ | { kind: 'deleteView'; table: TableDescription; view: ViewDescription; warnings: string[] }
  /** As a CSV file. null: the whole table. */ | { kind: 'export'; table: TableDescription; view: ViewDescription | null }
  /** Without an account. null: tables of the base to choose from. */ | { kind: 'shareByLink'; table: TableDescription | null }
  | { kind: 'base' | 'baseLook' | 'duplicateBase' | 'baseAsFile' | 'deleteBase' };
