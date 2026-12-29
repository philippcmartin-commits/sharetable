import { AppError, isId, ROUTES } from '@toastable/shared';
import type { AccessService, Actor, Cause, Door, FormRouteName, Id } from '@toastable/shared';
import { countOne, currentSettings, hashSecret, needRoom, newSecret, openFor, pictureFits, placeOf, signPicture, startOf } from '../accounts/index.ts';
import type { Accounts, Counter } from '../accounts/index.ts';
import type { FileContext } from '../data/attachments/upload.ts';
import type { FormContext } from '../data/forms/index.ts';
import * as forms from '../data/forms/index.ts';
import type { FormId } from '../data/forms/index.ts';
import type { Gate } from '../data/gate.ts';
import type { ReadBudget } from '../data/query/budget.ts';
import { FileAnswer } from '../http/answers.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { sentFile } from './attachments.ts';
import { pathId } from './content.ts';

/** As the app writes sizes. */
const MB = 1_000_000;
interface FormParts extends FileContext {
  access: Pick<AccessService, 'can' | 'canGrant'> & { createGate(actor: Actor, door: Door, via: Cause['via']): Gate };
  accounts: Pick<Accounts, 'data' | 'clock' | 'encryptionKey'>; budget: ReadBudget; log(entry: Record<string, unknown>): void;
}

export function formHandlers(parts: FormParts): Pick<Handlers, FormRouteName> { return { ...forPeople(parts), ...byLink(parts) }; }

type ByLink = 'lookForm' | 'sendForm' | 'formChoices' | 'formPicture' | 'uploadToForm';
function forPeople({ access, ...parts }: FormParts): Pick<Handlers, Exclude<FormRouteName, ByLink>> {
  const context: FormContext & forms.LinkContext = {
    ...parts, createGate: access.createGate, may: (...asked) => access.can(...asked).allowed, canGrant: (...asked) => access.canGrant(...asked),
  };
  // The pipeline has checked that it is the ID of a view or a page.
  const place = (input: Pick<HandlerInput, 'actor' | 'params'>) => ({ actor: input.actor, baseId: pathId(input, 'baseId'), formId: input.params['formId'] as FormId });
  return {
    readForm: (input) => forms.readForm(context, { ...place(input), draft: input.query.draft === '1' }),
    submitForm: (input) => forms.submitForm(context, place(input), input.body),
    searchFormChoices: (input) => forms.searchFormChoices(context, place(input), input.body),
    uploadForForm: (input) => forms.uploadForForm(context, place(input), pathId(input, 'fieldId'), () => sentFile(input)),

    listBaseFormLinks: (input) => ({ links: forms.listLinks(context, { actor: input.actor, baseId: pathId(input, 'baseId') }, null) }),
    listFormLinks(input) { const { formId, ...asked } = place(input); return { links: forms.listLinks(context, asked, formId) }; },
    createFormLink(input) {
      const secret = newSecret('form');
      const asked = place(input);
      const id = forms.createLink(context, asked, input.body, hashSecret(secret), (linkId) => { input.note({ formId: asked.formId }, linkId); });
      return { id, secret };
    },
    updateFormLink(input) {
      const { isOn } = input.body;
      input.note({ formId: place(input).formId, changed: Object.keys(input.body), ...(isOn === undefined ? {} : { isOn }) });
      forms.updateLink(context, place(input), pathId(input, 'formLinkId'), input.body);
    },
    removeFormLink(input) { input.note({ formId: place(input).formId }); forms.removeLink(context, place(input), pathId(input, 'formLinkId')); },
  };
}

/** Everything that somebody without an account can do. The secret is hashed here and goes no further. */
function byLink(parts: FormParts): Pick<Handlers, ByLink> {
  const { store, accounts, log, limits } = parts;
  const settings = () => currentSettings(accounts);
  const uploads = new forms.LinkUploads();
  const fileBytes = (): number => Math.min(limits().fileBytes, settings().formFileMaxMb * MB);
  const answersOf = (address: string, linkId: Id<'formLink'>): Counter[] => [{ what: 'formAnswersPerAddress', of: placeOf(address) }, { what: 'formAnswersPerLink', of: linkId }];
  const addressFor = (link: { id: Id<'formLink'> }) => (id: Id<'picture'>): string =>
    `${ROUTES.formPicture.path.replace(':formLinkId', link.id).replace(':pictureId', id)}?${new URLSearchParams(signPicture(accounts, link, id)).toString()}`;
  return {
    async formPicture({ params: { formLinkId, pictureId }, query }) {
      const isGood = isId('formLink', formLinkId) && isId('picture', pictureId) && pictureFits(accounts, { id: formLinkId }, pictureId, query);
      if (!isGood) throw new AppError('notFound', 'This form is closed');
      return new FileAnswer(await forms.pictureByLink(parts, formLinkId, pictureId));
    },
    lookForm(input) {
      const { linkId, form } = forms.openByLink(store, hashSecret(input.body.secret), { mostBytes: fileBytes(), most: settings().formFilesPerAnswer }, addressFor);
      return { ...form, startedAt: startOf(accounts, linkId), waitSeconds: settings().formSeconds };
    },
    sendForm({ address, body: { secret, startedAt, trap, key, values } }) {
      const now = settings();
      let counters: Counter[] = [];
      const check = ({ id }: { id: Id<'formLink'> }): boolean => {
        const passed = openFor(accounts, id, startedAt);
        counters = answersOf(address, id);
        needRoom(accounts, now, counters);
        const reason = trap !== '' ? 'trap' : passed < now.formSeconds * 1000 ? 'too quick' : null;
        // no text
        if (reason) log({ at: accounts.clock().toISOString(), job: 'form by link', formLinkId: id, notSaved: reason });
        return reason !== null;
      };
      forms.sendByLink(store, { secretHash: hashSecret(secret), key, values, mostFiles: now.formFilesPerAnswer, check });
      // Also what was thrown away. Otherwise a robot could tell by the limit that it was found out.
      countOne(accounts, counters);
      return { recordId: null };
    },
    formChoices({ address, body: { secret, startedAt, ...asked } }) {
      const counters: Counter[] = [{ what: 'formSearchesPerAddress', of: placeOf(address) }];
      return forms.searchByLink(store, hashSecret(secret), asked, ({ id }) => {
        openFor(accounts, id, startedAt);
        needRoom(accounts, settings(), counters);
        countOne(accounts, counters);
      });
    },
    async uploadToForm(input) {
      const secretHash = hashSecret(input.formSecret ?? '');
      const counters: Counter[] = [{ what: 'formFilesPerAddress', of: placeOf(input.address) }];
      forms.needOpenLink(store, secretHash);
      needRoom(accounts, settings(), counters);
      countOne(accounts, counters);
      const most = { nowMs: store.nowMs, fileBytes: fileBytes(), bytesPerDay: settings().formFilesMbPerDay * MB };
      return uploads.run(store.db, placeOf(input.address), most, (mostBytes) => {
        const context: FileContext = { ...parts, limits: () => ({ ...limits(), fileBytes: mostBytes }) };
        return forms.uploadByLink(context, secretHash, pathId(input, 'fieldId'), () => sentFile(input));
      });
    },
  };
}
