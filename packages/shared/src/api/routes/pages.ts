import { z } from 'zod';
import type { Permission } from '../../access/permissions.ts';
import { createInterfaceSchema, createPageSchema, pageChoicesSchema, readItemSchema, updateInterfaceSchema, updatePageSchema } from '../pages.ts';
import { revisionSchema } from '../../model/revision.ts';
import { openTablesSchema } from '../sharing.ts';
import type { Route } from '../routeTypes.ts';

const needs = (...permissions: Permission[]) => ({ kind: 'permission', permissions, scope: 'interfaceId' }) as const;
const all = '/api/v1/bases/:baseId/interfaces';
const one = `${all}/:interfaceId` as const;
const page = `${one}/pages/:pageId` as const;

/** Interfaces and their pages (decision 017). Records on them come through the usual routes with a door. */
export const pageRoutes = {
  listInterfaces: { method: 'GET', path: all, tokens: 'read', summary: 'Interfaces of a base that the person has a role on, with their pages', guard: { kind: 'signedIn', why: 'record.read is checked for each interface' } },
  createInterface: { method: 'POST', path: all, tokens: 'write', summary: 'Create an interface', guard: { kind: 'permission', permissions: ['interface.edit'], scope: 'baseId' }, audit: 'createInterface', body: createInterfaceSchema },
  updateInterface: { method: 'PATCH', path: one, summary: 'Change name, description, look or place', guard: needs('interface.edit'), body: updateInterfaceSchema },
  removeInterface: { method: 'DELETE', path: one, summary: 'Move to trash with its pages', guard: needs('interface.edit'), audit: 'removeInterface' },

  readPage: { method: 'GET', path: page, summary: 'A published page as the person may see it', guard: needs('record.read') },
  readPageDraft: { method: 'GET', path: `${page}/draft`, tokens: 'read', summary: 'The page as it is being built', guard: needs('interface.edit') },
  readPageCode: {
    method: 'GET', path: `${page}/code`, summary: 'The published code of the extension that this page shows',
    guard: { ...needs('record.read'), also: 'interface.edit for a draft' }, query: z.strictObject({ draft: z.literal('1').optional() }),
  },
  createPage: { method: 'POST', path: `${one}/pages`, takes: 'large', tokens: 'write', summary: 'Create a page; nobody but builders sees it before it is published', guard: needs('interface.edit'), body: createPageSchema },
  updatePage: { method: 'PATCH', path: page, takes: 'large', tokens: 'write', summary: 'Change the draft, the name or the place', guard: needs('interface.edit'), body: updatePageSchema },
  duplicatePage: { method: 'POST', path: `${page}/copy`, summary: 'A new page with the same draft', guard: needs('interface.edit') },
  removePage: { method: 'DELETE', path: page, summary: 'Move to trash', guard: needs('interface.edit'), audit: 'removePage' },
  planPublishing: {
    method: 'POST', path: `${page}/publish/plan`, summary: 'What people from outside would see of its tables; publishes nothing', body: z.strictObject({ ifRevision: revisionSchema }),
    guard: { ...needs('interface.edit'), also: 'every right that the page gives on its tables' },
  },
  publishPage: {
    method: 'POST', path: `${page}/publish`, summary: 'Make the draft what readers see', tokens: 'write', audit: 'publishPage', body: z.strictObject({ ifRevision: revisionSchema, open: openTablesSchema }),
    guard: { ...needs('interface.edit'), also: 'every right that the page gives on its tables' },
  },
  unpublishPage: { method: 'DELETE', path: `${page}/publish`, summary: 'Readers no longer see the page', guard: needs('interface.edit'), audit: 'unpublishPage' },

  readItem: { method: 'POST', path: `${page}/items/:item`, summary: 'The number or the chart at this place of a dashboard', guard: needs('record.read'), query: z.strictObject({ draft: z.literal('1').optional() }), body: readItemSchema },
  searchPageChoices: {
    method: 'POST', path: `${page}/choices`, summary: 'Records to choose from in a link field of a page', guard: { ...needs('record.read'), also: 'the field can be changed on the page' },
    query: z.strictObject({ draft: z.literal('1').optional() }), body: pageChoicesSchema,
  },
  clickPageButton: {
    method: 'POST', path: `${page}/buttons/:buttonId/:recordId`, summary: 'Click a button of a page for a record on it',
    guard: { ...needs('record.read'), also: 'the button is on the published page and the record is visible through it' },
  },
  readPageClick: { method: 'GET', path: `${page}/clicks/:runId`, summary: 'Whether an own click on this page is done', guard: { ...needs('record.read'), also: 'only runs that the same person started with a click on this page' } },
} satisfies Record<string, Route>;
