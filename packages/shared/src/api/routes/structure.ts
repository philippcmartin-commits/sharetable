import { z } from 'zod';
import { idSchema } from '../../model/ids.ts';
import { nameSchema } from '../../model/names.ts';
import { baseLookSchema } from '../../model/looks.ts';
import { timeZoneSchema } from '../../model/dates.ts';
import { fieldChangesSchema, fieldInputSchema } from '../../model/fields.ts';
import { revisionSchema } from '../../model/revision.ts';
import { viewChangesSchema, viewInputSchema } from '../../model/views.ts';
import { MAX_BATCH } from '../recordLimits.ts';
import type { Permission } from '../../access/permissions.ts';
import { openTablesSchema } from '../sharing.ts';
import type { Route, ScopeParam } from '../routeTypes.ts';

const name = nameSchema(255);
const description = z.string().max(5000);
const needs = <S extends ScopeParam>(permission: Permission, scope: S, also?: string) =>
  ({ kind: 'permission', permissions: [permission], scope, ...(also ? { also } : {}) }) as const;
const COMPUTED = 'computed fields may only draw on what the user can read in full; a field used by a record rule needs access.manage';
const visible = { kind: 'signedIn', why: 'filtered by access; notFound when nothing in the base is visible' } as const;
const table = '/api/v1/bases/:baseId/tables/:tableId';

export const structureRoutes = {
  listWorkspaces: { method: 'GET', path: '/api/v1/workspaces', summary: 'Workspaces and bases the user can open', guard: { kind: 'signedIn', why: 'list is filtered by access' }, tokens: 'read' },
  listDestinations: { method: 'GET', path: '/api/v1/destinations', summary: 'Names of the tables and interfaces in all bases the user can open, for jumping to them', guard: { kind: 'signedIn', why: 'list is filtered by access' } },
  createWorkspace: {
    method: 'POST', path: '/api/v1/workspaces', summary: 'Create a workspace; the creator becomes its Owner',
    guard: { kind: 'permission', permissions: ['users.manage'], scope: 'installation' }, audit: 'createWorkspace', body: z.strictObject({ name }),
  },
  updateWorkspace: { method: 'PATCH', path: '/api/v1/workspaces/:workspaceId', summary: 'Rename', guard: needs('base.manage', 'workspaceId'), body: z.strictObject({ name }) },
  removeWorkspace: { method: 'DELETE', path: '/api/v1/workspaces/:workspaceId', summary: 'Move to trash', guard: needs('access.manage', 'workspaceId'), confirm: true, audit: 'removeWorkspace' },
  listTrashedPlaces: { method: 'GET', path: '/api/v1/trash', summary: 'Deleted workspaces and bases the user could restore', guard: { kind: 'signedIn', why: 'list is filtered by access' } },
  restorePlace: {
    method: 'POST', path: '/api/v1/trash/restore', summary: 'Restore a workspace or base',
    guard: { kind: 'signedIn', why: 'access.manage is checked for the object in the body' }, audit: 'restorePlace', body: z.strictObject({ id: z.union([idSchema('workspace'), idSchema('base')]) }),
  },
  createBase: { method: 'POST', path: '/api/v1/workspaces/:workspaceId/bases', summary: 'Create a base', guard: needs('base.manage', 'workspaceId'), audit: 'createBase', body: z.strictObject({ name, timeZone: timeZoneSchema }) },
  readBase: { method: 'GET', path: '/api/v1/bases/:baseId', summary: 'Visible tables, fields and views, without conditions on hidden fields; also for people with a role on one table only', guard: visible, tokens: 'read' },
  readOpenApi: { method: 'GET', path: '/api/v1/bases/:baseId/openapi.json', summary: 'An OpenAPI 3.1 file of this base, with only the tables and fields the user can see', guard: visible, tokens: 'read' },
  updateBase: {
    method: 'PATCH', path: '/api/v1/bases/:baseId', summary: 'Change name, time zone or look', guard: needs('base.manage', 'baseId'),
    body: z.strictObject({ name: name.optional(), timeZone: timeZoneSchema.optional(), /** null: none. */ look: baseLookSchema.nullable().optional() }) },
  uploadPicture: {
    method: 'POST', path: '/api/v1/bases/:baseId/pictures', takes: 'file', summary: 'A picture for the look of a base, an interface or a form (multipart); PNG, JPEG, WebP or GIF, at most 2 MB',
    guard: { kind: 'signedIn', why: 'whoever may change the look in `place`: base.manage for a base, interface.edit for an interface, view.personal for the forms of a table' },
    query: z.strictObject({ place: z.union([idSchema('base'), idSchema('interface'), idSchema('table')]) }),
  },
  readPicture: {
    method: 'GET', path: '/api/v1/bases/:baseId/pictures/:pictureId', summary: 'A picture of a look',
    guard: { kind: 'signedIn', why: 'whoever opens the base; with interfaces only, the pictures of those interfaces and of the forms on them' },
  },
  removeBase: { method: 'DELETE', path: '/api/v1/bases/:baseId', summary: 'Move to trash', guard: needs('access.manage', 'baseId'), confirm: true, audit: 'removeBase' },

  createTable: {
    method: 'POST', path: '/api/v1/bases/:baseId/tables', takes: 'large', summary: 'Create a table',
    guard: needs('schema.manage', 'baseId', COMPUTED), tokens: 'write', body: z.strictObject({ name, description: description.default(''), fields: z.array(fieldInputSchema).min(1).max(200) }),
  },
  updateTable: {
    method: 'PATCH', path: table, summary: 'Rename or describe',
    guard: needs('schema.manage', 'tableId'), tokens: 'write', body: z.strictObject({ name: name.optional(), description: description.optional(), primaryFieldId: idSchema('field').optional() }),
  },
  duplicateTable: {
    method: 'POST', path: `${table}/duplicate`, summary: 'Copy a table with its fields, shared views, own personal views, rules and roles. Answers at once with the work that goes on, and warns if a sync is left behind',
    guard: needs('schema.manage', 'tableId', 'schema.manage on the base; sight of every field and record of the table and of all its fields draw on; schema.manage on the tables that get a link back; record.create for the records'),
    audit: 'duplicateTable', body: z.strictObject({ /** Without one: "Projects copy". */ name: name.optional(), withRecords: z.boolean().default(true) }),
  },
  removeTable: { method: 'DELETE', path: table, summary: 'Move to trash', guard: needs('schema.manage', 'tableId'), audit: 'removeTable' },
  createField: { method: 'POST', path: `${table}/fields`, takes: 'large', summary: 'Create a field', guard: needs('schema.manage', 'tableId', COMPUTED), tokens: 'write', body: fieldInputSchema },
  updateField: {
    method: 'PATCH', path: `${table}/fields/:fieldId`, takes: 'large', summary: 'Change a field: only what is sent. The answer lists cells that could not be converted',
    guard: needs('schema.manage', 'tableId', COMPUTED), tokens: 'write', body: z.strictObject({
      field: fieldChangesSchema,
      open: openTablesSchema,
      /** Saves nothing, but answers what would be lost. */ dryRun: z.boolean().default(false),
      /** The revision that was seen. Another one now: `conflict`, and nothing changes. */ ifRevision: revisionSchema.optional(),
      /** Without it a change that would lose something is refused. */ acceptLoss: z.boolean().default(false),
    }),
  },
  duplicateField: {
    method: 'POST', path: `${table}/fields/:fieldId/duplicate`, summary: 'Copy a field that people fill in, together with its values and the rules on it',
    guard: needs('schema.manage', 'tableId', 'sight of every record of the table; for a link also schema.manage on the linked table if that gets a link back'),
    tokens: 'write', audit: 'duplicateField', body: z.strictObject({ /** Without one: "Status copy". */ name: name.optional() }),
  },
  removeField: { method: 'DELETE', path: `${table}/fields/:fieldId`, summary: 'Move to trash', guard: needs('schema.manage', 'tableId', COMPUTED), audit: 'removeField' },

  checkFormula: {
    method: 'POST', path: `${table}/formula`, summary: 'Whether a formula works in this table, and what it gives; saves nothing',
    guard: needs('record.read', 'tableId', COMPUTED), tokens: 'read', body: z.strictObject({ formula: z.string().max(20_000), timeZone: timeZoneSchema.optional() }),
  },

  createView: {
    method: 'POST', path: `${table}/views`, takes: 'large', summary: 'Create a view', tokens: 'write',
    guard: needs('view.personal', 'tableId', 'a shared view needs view.manage; every field it uses must be readable'), body: viewInputSchema,
  },
  updateView: {
    method: 'PUT', path: `${table}/views/:viewId`, takes: 'large', summary: 'Change a view: only what is sent', tokens: 'write',
    guard: needs('view.personal', 'tableId', 'other than own personal views, before or after the change: view.manage'), body: viewChangesSchema,
  },
  removeView: { method: 'DELETE', path: `${table}/views/:viewId`, summary: 'Remove a view', guard: needs('view.personal', 'tableId', 'other than own personal views: view.manage') },

  movePlace: {
    method: 'POST', path: '/api/v1/bases/:baseId/order', summary: 'Put a table or view in front of another one, or at the end',
    guard: { kind: 'signedIn', why: 'a table needs schema.manage in the base, a view the right to change it' },
    body: z.union([
      z.strictObject({ id: idSchema('table'), before: idSchema('table').nullable() }),
      z.strictObject({ id: idSchema('view'), before: idSchema('view').nullable() }),
    ]),
  },
  readUses: {
    method: 'GET', path: '/api/v1/bases/:baseId/uses', summary: 'What stops working when a table, field or view is deleted: ask before you do it', guard: visible,
    query: z.strictObject({ id: z.union([idSchema('table'), idSchema('field'), idSchema('view')]) }),
  },
  readDependencies: {
    method: 'GET', path: '/api/v1/bases/:baseId/fields/:fieldId/dependencies', summary: 'What uses a field, and what it uses: fields, views, pages, automations, syncs, extensions and access rules',
    guard: { kind: 'signedIn', why: 'only what the user could open anyway; notFound for a field they cannot see' }, tokens: 'read',
  },
  listTrash: { method: 'GET', path: '/api/v1/bases/:baseId/trash', summary: 'Deleted things the user could see', guard: visible },
  restore: {
    method: 'POST', path: '/api/v1/bases/:baseId/trash/restore', summary: 'Restore; needs the permission that deleting it needed',
    guard: { kind: 'signedIn', why: 'the permission for deleting is checked for the object in the body; a token restores records only' }, tokens: 'write', audit: 'restore',
    /** `ids`: records of one table, all or none. */
    body: z.union([
      z.strictObject({ id: z.union([idSchema('table'), idSchema('field'), idSchema('view'), idSchema('record'), idSchema('automation'), idSchema('interface'), idSchema('page'), idSchema('extensionPlace')]), open: openTablesSchema }),
      z.strictObject({ ids: z.array(idSchema('record')).min(1).max(MAX_BATCH) }),
    ]),
  },
} satisfies Record<string, Route>;
