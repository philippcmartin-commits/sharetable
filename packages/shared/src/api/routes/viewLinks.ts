import {
  createViewLinkSchema, openViewSchema, previewViewLinkSchema, updateViewLinkSchema, viewChangeSchema, viewChoicesSchema, viewCreateSchema, viewDeleteSchema, viewFileSchema, viewItemSchema, viewPageSchema, viewRecordSchema,
  viewRecordsSchema,
} from '../viewLinks.ts';
import { signedPictureSchema } from '../pictures.ts';
import type { Route } from '../routeTypes.ts';

const links = '/api/v1/bases/:baseId/interfaces/:interfaceId/view-links';
const needs = { kind: 'permission', permissions: ['interface.share'], scope: 'interfaceId' } as const;
/** Whoever manages access sees every way into a base and can close it, also without the right to open one. */
const closing = { ...needs, grants: true } as const;
const publishing = 'every right that the pages give on their tables';
/** One look at a page takes several of them, and an open page asks again every minute. Guessing a password is slowed down on its own. */
const looking = { kind: 'public', often: true } as const;

/** Looking at an interface by link, without an account (decision 031), and changing what its pages allow (decision 034). */
export const viewLinkRoutes = {
  listViewLinks: { method: 'GET', path: links, summary: 'Links to look at an interface without a login', guard: closing },
  previewViewLink: {
    method: 'POST', path: `${links}/preview`, summary: 'What a stranger would see, with a link for half an hour', confirm: true, audit: 'previewViewLink', body: previewViewLinkSchema, guard: { ...needs, also: publishing },
  },
  createViewLink: { method: 'POST', path: links, summary: 'Let everybody with a link look at pages of the interface', confirm: true, audit: 'createViewLink', body: createViewLinkSchema, guard: { ...needs, also: publishing } },
  updateViewLink: {
    method: 'PATCH', path: `${links}/:viewLinkId`, summary: 'Switch on or off, change pages, password or end', audit: 'updateViewLink', body: updateViewLinkSchema,
    guard: { ...closing, also: 'as for creating, unless it only gets another name, is switched off, ends sooner or gets a password' },
  },
  removeViewLink: { method: 'DELETE', path: `${links}/:viewLinkId`, summary: 'Delete a link for good', guard: closing, audit: 'removeViewLink' },

  openView: { method: 'POST', path: '/api/v1/view/open', summary: 'Open an interface by link', guard: looking, body: openViewSchema },
  viewPage: { method: 'POST', path: '/api/v1/view/page', summary: 'A page by link', guard: looking, body: viewPageSchema },
  viewRecords: { method: 'POST', path: '/api/v1/view/records', takes: 'usual', summary: 'A stretch of a list on a page by link', guard: looking, body: viewRecordsSchema },
  viewRecord: { method: 'POST', path: '/api/v1/view/record', summary: 'One record on a page by link', guard: looking, body: viewRecordSchema },
  viewItem: { method: 'POST', path: '/api/v1/view/item', summary: 'A number or a chart of a dashboard by link', guard: looking, body: viewItemSchema },
  viewCode: { method: 'POST', path: '/api/v1/view/code', summary: 'The code of the extension on a page by link', guard: looking, body: viewPageSchema },
  viewPicture: {
    method: 'GET', path: '/api/v1/view/pictures/:viewLinkId/:pictureId', summary: 'A picture of the look of an interface by link, with an address that the server signed for a few minutes', guard: looking, query: signedPictureSchema,
  },
  viewChange: { method: 'POST', path: '/api/v1/view/change', takes: 'usual', summary: 'Change one record on a page by link', guard: looking, body: viewChangeSchema },
  viewCreate: { method: 'POST', path: '/api/v1/view/create', takes: 'usual', summary: 'Create one record on a page by link', guard: looking, body: viewCreateSchema },
  viewDelete: { method: 'POST', path: '/api/v1/view/delete', summary: 'Move one record on a page into the trash by link', guard: looking, body: viewDeleteSchema },
  viewChoices: { method: 'POST', path: '/api/v1/view/choices', summary: 'Records to choose from in a link field on a page by link', guard: looking, body: viewChoicesSchema },
  viewFile: {
    method: 'GET', path: '/api/v1/view/files/:viewLinkId/:recordId/:fieldId/:attachmentId', summary: 'A file on a page by link, with an address that the server signed for a few minutes', guard: looking, query: viewFileSchema,
  },
} satisfies Record<string, Route>;
