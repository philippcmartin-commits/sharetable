import { z } from 'zod';
import type { Permission } from '../../access/permissions.ts';
import { revisionSchema } from '../../model/revision.ts';
import { createExtensionPlaceSchema, createExtensionSchema, extensionFileSchema, publishExtensionSchema, updateExtensionPlaceSchema, updateExtensionSchema } from '../extensions.ts';
import type { Route } from '../routeTypes.ts';

const writes = { kind: 'permission', permissions: ['extension.edit'], scope: 'workspaceId' } as const;
const inBase = (...permissions: Permission[]) => ({ kind: 'permission', permissions, scope: 'baseId' }) as const;
const all = '/api/v1/workspaces/:workspaceId/extensions';
const one = `${all}/:extensionId` as const;
const usable = '/api/v1/bases/:baseId/extensions';
const builds = { kind: 'signedIn', why: 'record.read in the base, and schema.manage there or interface.edit there or on an interface of it, are checked' } as const;
const buildsPlaces = { ...inBase('schema.manage'), also: 'every table and field it gets must be readable' } as const;
const places = '/api/v1/bases/:baseId/extension-places';
const place = `${places}/:extensionPlaceId` as const;

/** Extensions (decision 021). No route here takes tokens: a token belongs to bases, and an extension to the whole workspace. */
export const extensionRoutes = {
  listExtensions: { method: 'GET', path: all, summary: 'Extensions of a workspace, with those in the trash', guard: writes },
  createExtension: { method: 'POST', path: all, summary: 'A new extension that works and does nothing yet', guard: writes, audit: 'createExtension', body: createExtensionSchema },
  addExtensionFile: {
    method: 'POST', path: `${all}/file`, takes: 'bulk', summary: 'Add an extension that was saved as a file. It comes as a draft that nobody can use before somebody publishes it',
    guard: writes, audit: 'addExtensionFile', body: extensionFileSchema,
  },
  readExtension: { method: 'GET', path: one, summary: 'The draft with all files', guard: writes },
  updateExtension: { method: 'PATCH', path: one, takes: 'bulk', summary: 'Save the draft, or change name and description', guard: writes, body: updateExtensionSchema },
  previewExtension: { method: 'POST', path: `${one}/preview`, summary: 'Translate the saved draft, or say what is wrong in it', guard: writes },
  publishExtension: { method: 'POST', path: `${one}/publish`, summary: 'Make a version of the draft that never changes', guard: writes, audit: 'publishExtension', body: publishExtensionSchema },
  listExtensionVersions: { method: 'GET', path: `${one}/versions`, summary: 'What was published, the newest first', guard: writes },
  readExtensionVersion: { method: 'GET', path: `${one}/versions/:version`, summary: 'The files of a version', guard: writes },
  draftFromVersion: { method: 'POST', path: `${one}/versions/:version/draft`, summary: 'Make the files of a version the draft again', guard: writes, body: z.strictObject({ ifRevision: revisionSchema }) },
  saveExtensionFile: { method: 'GET', path: `${one}/file`, summary: 'The draft as a file, to add it elsewhere', guard: writes },
  removeExtension: { method: 'DELETE', path: one, summary: 'Move to trash. Pages and bases that use it stay empty until it comes back', guard: writes, audit: 'removeExtension' },
  restoreExtension: { method: 'POST', path: `${one}/restore`, summary: 'Bring it back from the trash', guard: writes, audit: 'restoreExtension' },

  listUsableExtensions: { method: 'GET', path: usable, summary: 'Published extensions of the workspace, for whoever builds in this base', guard: builds },
  readUsableExtension: { method: 'GET', path: `${usable}/:extensionId`, summary: 'Published versions of one of them, with what each needs', guard: builds },
  createExtensionPlace: { method: 'POST', path: places, takes: 'large', summary: 'Put an extension beside the tables of a base', guard: buildsPlaces, audit: 'createExtensionPlace', body: createExtensionPlaceSchema },
  readExtensionPlace: { method: 'GET', path: place, summary: 'An extension in a base as the person may see it', guard: inBase('record.read') },
  readPlaceCode: { method: 'GET', path: `${place}/code`, summary: 'The published code for this place', guard: inBase('record.read') },
  updateExtensionPlace: {
    method: 'PATCH', path: place, takes: 'large', summary: 'Change name, order, version, tables or settings', guard: buildsPlaces, audit: 'updateExtensionPlace', body: updateExtensionPlaceSchema,
  },
  removeExtensionPlace: { method: 'DELETE', path: place, summary: 'Move to trash. The extension itself stays', guard: inBase('schema.manage'), audit: 'removeExtensionPlace' },
} satisfies Record<string, Route>;
