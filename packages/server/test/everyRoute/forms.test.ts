import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import type { FormRouteName } from '@toastable/shared';
import { MARK, newSite, upload } from './cast.ts';
import type { Site, Things } from './cast.ts';
import { everyRoute, inBase, inTable, open } from './matrix.ts';
import type { Case, Expected } from './matrix.ts';

const form = (t: Things) => `/bases/${t.base}/forms/${t.form}`;
const answer = (t: Things) => ({ key: randomUUID(), values: { [t.nameField]: `${MARK} answer` } });
/** Filling in takes a role that may add records, also only to look at the questions. */
const fillsIn: Expected = inTable('editor', { reads: true });
/** Publishing for strangers is a separate permission that only Owners have by themselves. */
const publishers = inBase('owner');
const managers = inBase('owner', { reads: true, but: { viewingAs: 'notAllowed' } });
const opened = async (t: Things, site: Site): Promise<string> => (await site.send('stranger', 'POST', '/forms/open', { secret: t.formSecret })).body.startedAt;
const byLink = (request: Case['request'], through?: string): Case => ({ expected: open(), alone: true, request, ...(through ? { through } : {}) });

const cases: Record<FormRouteName, Case> = {
  readForm: { expected: fillsIn, request: (t) => [form(t)] },
  submitForm: { expected: fillsIn, request: (t) => [form(t), answer(t)] },
  uploadForForm: { expected: fillsIn, request: (t) => [`${form(t)}/files/${t.filesField}`, upload()] },
  searchFormChoices: { expected: fillsIn, request: (t) => [`${form(t)}/choices`, { fieldId: t.linkField, search: 'open' }] },
  listBaseFormLinks: { expected: managers, request: (t) => [`/bases/${t.base}/form-links`] },
  listFormLinks: { expected: managers, request: (t) => [`${form(t)}/links`] },
  createFormLink: { expected: publishers, request: (t) => [`${form(t)}/links`, { name: `${MARK} New` }] },
  updateFormLink: { expected: publishers, request: (t) => [`${form(t)}/links/${t.formLink}`, { publishAgain: true }] },
  removeFormLink: { expected: publishers, request: (t) => [`${form(t)}/links/${t.formLink}`] },
  lookForm: byLink((t) => ['/forms/open', { secret: t.formSecret }]),
  sendForm: byLink(async (t, _actor, _send, site) => ['/forms/send', { ...answer(t), secret: t.formSecret, startedAt: await opened(t, site) }]),
  formChoices: byLink(async (t, _actor, _send, site) => ['/forms/choices', { secret: t.formSecret, fieldId: t.linkField, search: 'open', startedAt: await opened(t, site) }]),
  // Its secret stands in a header, which is tried in test/forms.
  formPicture: byLink(async (t, _actor, send) => [String((await send('stranger', 'POST', '/forms/open', { secret: t.formSecret })).body.look.logo).replace('/api/v1', '')]),
  uploadToForm: byLink((t) => [`/forms/files/${t.filesField}`, upload()], 'notFound'),
};
everyRoute(cases);

it('a form page is for people with the interface, and the same form as a view is not', async () => {
  const { send, t, stop } = await newSite();
  const page = `/bases/${t.base}/forms/${t.formPage}`;
  const answers = async (actor: Parameters<typeof send>[0]) => [(await send(actor, 'GET', page)).code, (await send(actor, 'POST', page, answer(t))).code, (await send(actor, 'GET', form(t))).code];
  // A viewer of the interface may look at its pages, and adds no records.
  expect(await answers('pageOnly')).toEqual(['notAllowed', 'notAllowed', 'notFound']);
  expect(await answers('outsider')).toEqual(['notFound', 'notFound', 'notFound']);
  expect(await answers('stranger')).toEqual(['notSignedIn', 'notSignedIn', 'notSignedIn']);
  expect(await answers('editor')).toEqual([undefined, undefined, undefined]);
  await stop();
}, 30_000);
