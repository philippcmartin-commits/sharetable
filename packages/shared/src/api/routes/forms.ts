import { signedPictureSchema } from '../pictures.ts';
import type { Permission } from '../../access/permissions.ts';
import { createFormLinkSchema, formChoicesSchema, formDraftSchema, lookFormSchema, searchChoicesSchema, sendFormSchema, submitFormSchema, updateFormLinkSchema } from '../forms.ts';
import type { Route } from '../routeTypes.ts';

/** `:formId` is a view of the type form, or a page of an interface. */
const form = '/api/v1/bases/:baseId/forms/:formId';
const needs = (...permissions: Permission[]) => ({ kind: 'permission', permissions, scope: 'baseId' }) as const;
const byForm = { kind: 'signedIn', why: 'record.create through the form: the view with the rights in the base, the page with those on the interface' } as const;
const byLink = { kind: 'public' } as const;
/** Whoever manages access sees every way into a base and can close it, also without the right to open one. */
const links = { ...needs('form.publishLink'), grants: true } as const;

export const formRoutes = {
  readForm: { method: 'GET', path: form, summary: 'The questions of a form', guard: byForm, query: formDraftSchema },
  submitForm: { method: 'POST', path: form, takes: 'large', summary: 'Send a form that was filled in', guard: byForm, body: submitFormSchema },
  uploadForForm: { method: 'POST', path: `${form}/files/:fieldId`, takes: 'file', summary: 'One file for a form that is being filled in (multipart)', guard: byForm },
  searchFormChoices: { method: 'POST', path: `${form}/choices`, summary: 'Records to choose from in a link field of a form', guard: byForm, body: searchChoicesSchema },

  listBaseFormLinks: { method: 'GET', path: '/api/v1/bases/:baseId/form-links', summary: 'All links to forms of a base', guard: { ...needs('access.manage'), grants: true } },
  listFormLinks: { method: 'GET', path: `${form}/links`, summary: 'Links to a form that work without a login', guard: { ...links, also: 'the form is in this base' } },
  createFormLink: {
    method: 'POST', path: `${form}/links`, summary: 'Publish the form by link, as it is now', confirm: true, audit: 'createFormLink', body: createFormLinkSchema,
    guard: { ...needs('form.publishLink'), also: 'everything the form asks and offers is readable and writable for the person' },
  },
  updateFormLink: {
    method: 'PATCH', path: `${form}/links/:formLinkId`, summary: 'Switch on or off, set an end, publish the form again', audit: 'updateFormLink', body: updateFormLinkSchema,
    guard: { ...links, also: 'as for creating, unless it only gets another name or is switched off' },
  },
  removeFormLink: { method: 'DELETE', path: `${form}/links/:formLinkId`, summary: 'Delete a link for good; its answers stay', guard: needs('form.publishLink'), audit: 'removeFormLink' },

  lookForm: { method: 'POST', path: '/api/v1/forms/open', summary: 'Open a form by link', guard: byLink, body: lookFormSchema },
  sendForm: { method: 'POST', path: '/api/v1/forms/send', takes: 'large', summary: 'Send a form by link', guard: byLink, body: sendFormSchema },
  formChoices: { method: 'POST', path: '/api/v1/forms/choices', summary: 'Records to choose from in a link field of a form by link', guard: byLink, body: formChoicesSchema },
  formPicture: {
    method: 'GET', path: '/api/v1/forms/pictures/:formLinkId/:pictureId', summary: 'A picture of the look of a form by link, with an address that the server signed for a few minutes', guard: byLink, query: signedPictureSchema,
  },
  uploadToForm: { method: 'POST', path: '/api/v1/forms/files/:fieldId', takes: 'file', summary: 'One file for a form by link (multipart, the secret in the header x-form-secret)', guard: byLink },
} satisfies Record<string, Route>;
