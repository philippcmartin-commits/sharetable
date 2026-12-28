import { AppError, cutShort, phrase } from '@sharetable/shared';
import type { Field, Id, Permission, Said, Scope, TableAccess } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import type { Gate } from '../gate.ts';
import type { BaseSchema, TableSchema } from '../memory/schema.ts';
import { prepared } from '../memory/statements.ts';
import { refuseReadOnly, unknownTable } from '../records/request.ts';
import type { RecordStore } from '../records/store.ts';

/** What decides which records start automations. It has to know when views change, because the same records are then in or out for another reason. */
export interface AutomationPort {
  /** Everything until now is judged by the old state. Opens a transaction. */ finish(baseId: Id<'base'>): void;
  /** `change` in one transaction, after which nothing starts only because of it. */ switching<T>(baseId: Id<'base'>, automationIds: readonly Id<'automation'>[], change: () => T): T;
  /** The ones that wait for something in this view. */ usingView(baseId: Id<'base'>, viewId: Id<'view'>): Id<'automation'>[];
}
export interface StructureContext { db: Database; store: RecordStore; clock: () => number; /** Without it nothing starts by itself. */ automations?: AutomationPort }
/** Who builds. `gate` knows tables, fields and records; `may` answers for workspaces, bases and what is in the trash. */
export interface Builder {
  gate: Gate;
  may(permission: Permission, scope: Scope | null): boolean;
  /** The same for something that is in the trash. */ mayInTrash(permission: Permission, scope: Scope): boolean;
  /** Told inside the transaction which workspace or base is new, for the audit log. */ made?(id: string): void;
}
export const missing = (): AppError => new AppError('notFound', 'This does not exist, or you have no access to it');
export const notAllowed = (message: Said = phrase('Your role does not allow this')): AppError => new AppError('notAllowed', message);

/** For a place that the person can see. Whoever can't see it gets the same answer as for one that doesn't exist. */
export function needPlace(builder: Builder, permission: Permission, scope: Scope): void {
  refuseReadOnly(builder.gate);
  if (builder.may(permission, scope)) return;
  throw builder.may('record.read', scope) ? notAllowed() : missing();
}

/** Somebody else was faster, so what this person saw isn't what they would change. */
export function needRevision(seen: string | undefined, now: () => string): void {
  if (seen !== undefined && seen !== now()) throw new AppError('conflict', 'Somebody else changed this in the meantime. Read it again before you change it', { path: ['ifRevision'] });
}

export interface OpenTable { schema: BaseSchema; table: TableSchema; access: TableAccess }
export function openTable({ store }: StructureContext, { gate }: Builder, baseId: Id<'base'>, tableId: Id<'table'>, permission: Permission): OpenTable {
  const access = gate.table(tableId);
  const schema = store.memory.schema(baseId);
  const table = schema?.tables.get(tableId);
  if (!schema || !table || access.permissions.size === 0) throw unknownTable();
  if (!access.permissions.has(permission)) throw notAllowed();
  return { schema, table, access };
}
export function fieldIn({ table, access }: OpenTable, fieldId: Id<'field'>): Field {
  const field = table.fields.find((one) => one.id === fieldId);
  if (!field || (access.fields.get(fieldId) ?? 'hidden') === 'hidden') throw missing();
  return field;
}
/** Rewriting a whole column needs sight of the whole column. */
export function needWholeTable({ access }: Pick<OpenTable, 'access'>): void {
  if (access.recordFilters !== null) throw notAllowed(phrase('You see only some records of this table, so you cannot change all of them'));
}

const PLACES = { workspaces: 'SELECT max(position) AS last FROM workspaces WHERE ? IS NOT NULL', bases: 'SELECT max(position) AS last FROM bases WHERE workspace_id = ?',
  tables: 'SELECT max(position) AS last FROM tables WHERE base_id = ?', fields: 'SELECT max(position) AS last FROM fields WHERE table_id = ?',
  interfaces: 'SELECT max(position) AS last FROM interfaces WHERE base_id = ?', pages: 'SELECT max(position) AS last FROM pages WHERE interface_id = ?',
  views: 'SELECT max(position) AS last FROM views WHERE table_id = ?', automations: 'SELECT max(position) AS last FROM automations WHERE base_id = ?',
  extensionPlaces: 'SELECT max(position) AS last FROM extension_places WHERE base_id = ?' } as const;
/** Things in the trash keep their place, so they come back to it. */
export const nextPosition = (db: Database, kind: keyof typeof PLACES, inside: string): number => Number(prepared(db, PLACES[kind]).get(inside)?.['last'] ?? 0) + 1;

const NAMES = { tables: 'SELECT id, name FROM tables WHERE base_id = ? AND deleted_at IS NULL', fields: 'SELECT id, name FROM fields WHERE table_id = ? AND deleted_at IS NULL' } as const;
const namesIn = (db: Database, kind: keyof typeof NAMES, inside: string, except: string): Set<string> =>
  new Set(prepared(db, NAMES[kind]).all(inside).filter((row) => row['id'] !== except).map((row) => String(row['name']).toLowerCase()));
/** Scripts and imports find tables and fields by their name, so it is there once. Hidden fields count: two fields with one name would confuse everyone who sees both. */
export function needFreeName(db: Database, kind: keyof typeof NAMES, inside: string, name: string, itself = ''): void {
  if (namesIn(db, kind, inside, itself).has(name.toLowerCase())) throw new AppError('conflict', kind === 'tables' ? phrase('There is already a table with this name') : phrase('There is already a field with this name'), { path: ['name'] });
}
/** "Tasks", "Tasks 2" and so on, for names the program chooses. */
export function freeName(db: Database, kind: keyof typeof NAMES, inside: string, wanted: string, itself = ''): string {
  const taken = namesIn(db, kind, inside, itself);
  let name = wanted;
  for (let number = 2; taken.has(name.toLowerCase()); number += 1) name = `${cutShort(wanted, 245)} ${number}`;
  return name;
}
