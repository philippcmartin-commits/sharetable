import { AppError, ROUTES, VIEW_LINK, isId } from '@sharetable/shared';
import type { AccessService, Actor, Cause, Door, Id, Reach, ViewLinkRouteName } from '@sharetable/shared';
import { currentSettings, fileFits, hashSecret, newSecret, passFits, passFor, placeOf, signFile, viewPasswordFits } from '../accounts/index.ts';
import type { Accounts } from '../accounts/index.ts';
import type { FileFolder } from '../data/files/folder.ts';
import type { Gate } from '../data/gate.ts';
import type { Reads } from '../data/query/read.ts';
import type { RecordStore } from '../data/records/store.ts';
import * as links from '../data/viewLinks/index.ts';
import type { FilePlace, LinkContext, StoredViewLink, Stranger } from '../data/viewLinks/index.ts';
import { FileAnswer } from '../http/answers.ts';
import { RequestCounter } from '../http/limits.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { pathId } from './content.ts';

/** Of everybody who uses the same link, wherever they are. */
const PER_LINK_AND_MINUTE = 6000;
interface ViewLinkParts {
  store: RecordStore; clock: () => number; reads: Reads; files: FileFolder;
  access: Pick<AccessService, 'can'> & { createGate(actor: Actor, door: Door, via: Cause['via']): Gate };
  accounts: Pick<Accounts, 'data' | 'clock' | 'encryptionKey' | 'passwords'>; /** How others get to this server. */ reach(): Reach | null;
}
export function viewLinkHandlers(parts: ViewLinkParts): Pick<Handlers, ViewLinkRouteName> {
  const context = { ...parts, createGate: parts.access.createGate, may: (...asked: Parameters<LinkContext['may']>) => parts.access.can(...asked).allowed, isAllowed: () => currentSettings(parts.accounts).viewLinks };
  return { ...forPeople(parts, context), ...forStrangers(parts, context) };
}

type ForPeople = 'listViewLinks' | 'previewViewLink' | 'createViewLink' | 'updateViewLink' | 'removeViewLink';
function forPeople({ accounts, reach }: ViewLinkParts, context: LinkContext): Pick<Handlers, ForPeople> {
  const asked = (input: Pick<HandlerInput, 'actor' | 'params'>) => ({ actor: input.actor, baseId: pathId(input, 'baseId'), interfaceId: pathId(input, 'interfaceId') });
  return {
    listViewLinks: async (input) => ({ ...await links.listViewLinks(context, asked(input)), isAllowed: context.isAllowed(), reach: reach() }),
    previewViewLink(input) {
      const secret = newSecret('view');
      const { pages } = input.body;
      const trial = links.createTrial(context, asked(input), pages, { secretHash: hashSecret(secret), minutes: VIEW_LINK.trialMinutes }, (id) => { input.note({ interfaceId: pathId(input, 'interfaceId'), pages: pages.length }, id); });
      return { secret, ...links.describeTrial(context, trial) };
    },
    async createViewLink(input) {
      const { password, pages, expiresAt } = input.body;
      // Before a password is hashed, which takes a moment, and once more when the link is written.
      links.needSharable(context, asked(input), pages);
      const passwordHash = password === null ? null : await accounts.passwords.hash(password);
      input.checkAgain();
      const secret = newSecret('view');
      const id = links.createViewLink(context, asked(input), input.body, { secretHash: hashSecret(secret), passwordHash }, (made) => {
        input.note({ interfaceId: pathId(input, 'interfaceId'), pages: pages.map(({ pageId }) => pageId), hasEnd: expiresAt !== null, hasPassword: password !== null }, made);
      });
      return { id, secret };
    },
    async updateViewLink(input) {
      const { password, ...changes } = input.body;
      const id = pathId(input, 'viewLinkId');
      const link = links.needLink(context, asked(input), id);
      // Closing is never held up. Opening wider needs the password again, like making a link.
      if (links.opensMore(link, input.body) && !input.signedIn?.confirmed) throw new AppError('passwordNeeded', 'Please enter your password again');
      const passwordHash = typeof password === 'string' ? await accounts.passwords.hash(password) : password;
      if (typeof password === 'string') input.checkAgain();
      input.note({ interfaceId: pathId(input, 'interfaceId'), changed: Object.keys(input.body).filter((name) => name !== 'despiteRules'), ...(changes.isOn === undefined ? {} : { isOn: changes.isOn }) });
      links.updateViewLink(context, asked(input), id, { ...changes, ...(passwordHash === undefined ? {} : { passwordHash }) });
    },
    removeViewLink(input) { input.note({ interfaceId: pathId(input, 'interfaceId') }); links.removeViewLink(context, asked(input), pathId(input, 'viewLinkId')); },
  };
}

type ByLink = { address: string; body: { secret: string; pass?: string | undefined } };
/** Everything that somebody without an account can do. The secret is hashed here and goes no further. */
function forStrangers({ store, accounts, clock }: ViewLinkParts, context: links.StrangerContext): Pick<Handlers, Exclude<ViewLinkRouteName, ForPeople>> {
  const lanes = new links.LinkLanes();
  const counter = new RequestCounter();
  const { db } = store;
  const signedAddress = (link: StoredViewLink, place: FilePlace): string => {
    const path = ROUTES.viewFile.path.replace(/:(\w+)/g, (_, name: string) => ({ ...place, viewLinkId: link.id } as Record<string, unknown>)[name] as string);
    return `${path}?${new URLSearchParams({ page: place.pageId, ...(place.item === undefined ? {} : { item: String(place.item) }), ...signFile(accounts, link, partsOf(place)) }).toString()}`;
  };
  const strangerWith = (link: StoredViewLink | null, address: string): Stranger => ({ link, from: hashSecret(placeOf(address)).slice(0, 16), addressOf: signedAddress });
  /** One answer for everything that keeps somebody out, before the page or anything else that they asked for is looked at. */
  const look = async <T>({ address, body }: ByLink, work: (stranger: Stranger) => T | Promise<T>): Promise<T> => {
    const link = links.linkBySecret(db, hashSecret(body.secret));
    if (!link || !passFits(accounts, link, body.pass)) throw links.closedLink();
    return inLane(link, () => work(strangerWith(links.linkById(db, link.id), address)));
  };
  const inLane = <T>(link: StoredViewLink, work: () => T | Promise<T>): Promise<T> => {
    const wait = counter.take([{ key: link.id, perMinute: PER_LINK_AND_MINUTE }], clock());
    if (wait !== null) throw new AppError('tooManyRequests', 'Too many requests. Try again later.', { retryAfter: wait });
    return lanes.run(link.id, work);
  };
  return {
    async openView({ address, body: { secret, pass, password, again } }) {
      const link = links.linkBySecret(db, hashSecret(secret));
      const isRight = password !== undefined && password !== '' ? await viewPasswordFits(accounts, secret, link, password, address) : false;
      const now = link && links.linkById(db, link.id);
      // Another password since then: what was typed was the old one.
      if (!link || !now || now.passwordHash !== link.passwordHash || !(isRight || passFits(accounts, now, pass))) throw links.closedLink();
      const opened = links.openView(context, strangerWith(now, address));
      if (!again) links.countOpening(db, now.id);
      // Going on with a pass doesn't make it last longer: twelve hours after the password was typed it is asked again.
      return { ...opened, pass: isRight || now.passwordHash === null ? passFor(accounts, now) : pass ?? null };
    },
    viewPage: (input) => look(input, (stranger) => links.viewPage(context, stranger, input.body)),
    viewRecords: (input) => look(input, (stranger) => links.viewRecords(context, stranger, input.body)),
    viewRecord: (input) => look(input, (stranger) => links.viewRecord(context, stranger, input.body)),
    viewItem: (input) => look(input, (stranger) => links.viewItem(context, stranger, input.body)),
    viewCode: (input) => look(input, (stranger) => links.viewCode(context, stranger, input.body)),
    async viewFile({ address, params, query: { page, item, ...proof } }) {
      const { viewLinkId, recordId, fieldId, attachmentId } = params;
      if (!isId('viewLink', viewLinkId) || !isId('record', recordId) || !isId('field', fieldId) || !isId('attachment', attachmentId)) throw links.closedLink();
      const place: FilePlace = { pageId: page, item, recordId, fieldId, attachmentId };
      const link = links.linkById(db, viewLinkId);
      if (!link || !fileFits(accounts, link, partsOf(place), proof)) throw links.closedLink();
      return new FileAnswer(await inLane(link, () => links.viewFile(context, strangerWith(links.linkById(db, link.id), address), place)));
    },
  };
}
/** What the address of a file is good for. */
const partsOf = ({ pageId, item, recordId, fieldId, attachmentId }: FilePlace): string[] => [pageId, String(item ?? ''), recordId, fieldId, attachmentId];
