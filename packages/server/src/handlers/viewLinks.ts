import { AppError, ROUTES, VIEW_LINK, isId } from '@toastable/shared';
import type { AccessService, Actor, Cause, Door, Id, Reach, TableLinkRouteName, ViewLinkRouteName } from '@toastable/shared';
import { countOne, currentSettings, fileFits, hashSecret, needRoom, newSecret, openVersion, passFits, passFor, pictureFits, placeOf, sealVersion, signFile, signPicture, viewPasswordFits } from '../accounts/index.ts';
import type { Accounts, Counter } from '../accounts/index.ts';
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
import { tableLinkHandlers } from './tableLinks.ts';

/** Of everybody who uses the same link, wherever they are. */
const PER_LINK_AND_MINUTE = 6000;
interface ViewLinkParts {
  store: RecordStore; clock: () => number; reads: Reads; files: FileFolder;
  access: Pick<AccessService, 'can'> & { createGate(actor: Actor, door: Door, via: Cause['via']): Gate };
  accounts: Pick<Accounts, 'data' | 'clock' | 'encryptionKey' | 'passwords'>; /** How others get to this server. */ reach(): Reach | null;
  /** Tells open screens that the interfaces of this base are different. */ interfacesChanged(baseId: Id<'base'>): void;
}
export function viewLinkHandlers(parts: ViewLinkParts): Pick<Handlers, ViewLinkRouteName | TableLinkRouteName> {
  const context = {
    ...parts, createGate: parts.access.createGate, may: (...asked: Parameters<LinkContext['may']>) => parts.access.can(...asked).allowed,
    isAllowed: () => currentSettings(parts.accounts).viewLinks, mayAllowChanges: () => currentSettings(parts.accounts).viewLinksMayChange,
  };
  return { ...forPeople(parts, context), ...forStrangers(parts, context), ...tableLinkHandlers({ ...parts, context }) };
}

type ForPeople = 'listViewLinks' | 'previewViewLink' | 'createViewLink' | 'updateViewLink' | 'removeViewLink';
function forPeople({ accounts, reach }: ViewLinkParts, context: LinkContext): Pick<Handlers, ForPeople> {
  const asked = (input: Pick<HandlerInput, 'actor' | 'params'>) => ({ actor: input.actor, baseId: pathId(input, 'baseId'), interfaceId: pathId(input, 'interfaceId') });
  return {
    listViewLinks: async (input) => ({ ...await links.listViewLinks(context, asked(input)), isAllowed: context.isAllowed(), mayAllowChanges: context.mayAllowChanges(), reach: reach() }),
    previewViewLink(input) {
      const secret = newSecret('view');
      const made = (id: Id<'viewLink'>): void => { input.note({ interfaceId: pathId(input, 'interfaceId'), pages: input.body.pages.length }, id); };
      const described = links.createTrial(context, asked(input), input.body, { secretHash: hashSecret(secret), minutes: VIEW_LINK.trialMinutes }, { made, describe: (trial) => links.describeTrial(context, trial) });
      return { secret, ...described };
    },
    async createViewLink(input) {
      const { password, pages, expiresAt, mayChange, mayDelete } = input.body;
      // Before a password is hashed, which takes a moment, and once more when the link is written.
      links.needSharable(context, asked(input), pages, mayChange);
      const passwordHash = password === null ? null : await accounts.passwords.hash(password);
      input.checkAgain();
      const secret = newSecret('view');
      const id = links.createViewLink(context, asked(input), input.body, { secretHash: hashSecret(secret), passwordHash }, (made) => {
        input.note({ interfaceId: pathId(input, 'interfaceId'), pages: pages.map(({ pageId }) => pageId), hasEnd: expiresAt !== null, hasPassword: password !== null, mayChange, mayDelete }, made);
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
      const switches = Object.fromEntries((['isOn', 'mayChange', 'mayDelete'] as const).flatMap((name) => (changes[name] === undefined ? [] : [[name, changes[name]]])));
      input.note({ interfaceId: pathId(input, 'interfaceId'), changed: Object.keys(input.body).filter((name) => name !== 'despiteRules'), ...switches });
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
  const pictureAddress = (link: StoredViewLink, id: Id<'picture'>): string =>
    `${ROUTES.viewPicture.path.replace(':viewLinkId', link.id).replace(':pictureId', id)}?${new URLSearchParams(signPicture(accounts, link, id)).toString()}`;
  const strangerWith = (link: StoredViewLink | null, address: string): Stranger => ({
    link, from: hashSecret(placeOf(address)).slice(0, 16), addressOf: signedAddress, pictureAddress,
    versionOf: (one, record) => sealVersion(accounts, one, record), revisionIn: (one, recordId, version) => openVersion(accounts, one, recordId, version) ?? Number.MAX_SAFE_INTEGER,
  });
  /**
   * One answer for everything that keeps somebody out, before the page or anything else that they asked for is looked at. `work` gets the link as it was then:
   * another password while they wait in the lane keeps them out, too.
   */
  const look = async <T>({ address, body }: ByLink, work: (stranger: Stranger) => T | Promise<T>): Promise<T> => {
    const link = links.linkBySecret(db, hashSecret(body.secret));
    if (!link || !passFits(accounts, link, body.pass)) throw links.closedLink();
    return inLane(link, () => work(strangerWith(link, address)));
  };
  const inLane = <T>(link: StoredViewLink, work: () => T | Promise<T>): Promise<T> => {
    const wait = counter.take([{ key: link.id, perMinute: PER_LINK_AND_MINUTE }], clock());
    if (wait !== null) throw new AppError('tooManyRequests', 'Too many requests. Try again later.', { retryAfter: wait });
    return lanes.run(link.id, work);
  };
  /** Every try counts, also one that is refused then. */
  const counting = (address: string, whats: readonly ('linkChangesPerLink' | 'linkChangesPerAddress' | 'formSearchesPerAddress')[]) => (link: StoredViewLink): void => {
    const counters = whats.map((what): Counter => ({ what, of: what === 'linkChangesPerLink' ? link.id : placeOf(address) }));
    needRoom(accounts, currentSettings(accounts), counters);
    countOne(accounts, counters);
  };
  const change = <T>(input: ByLink, work: (stranger: Stranger, count: (link: StoredViewLink) => void) => Promise<T>): Promise<T> =>
    look(input, (stranger) => work(stranger, counting(input.address, ['linkChangesPerAddress', 'linkChangesPerLink'])));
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
    async viewPicture({ address, params: { viewLinkId, pictureId }, query }) {
      const link = isId('viewLink', viewLinkId) ? links.linkById(db, viewLinkId) : null;
      if (!link || !isId('picture', pictureId) || !pictureFits(accounts, link, pictureId, query)) throw links.closedLink();
      return new FileAnswer(await inLane(link, () => links.viewPicture(context, strangerWith(link, address), pictureId)));
    },
    viewChange: (input) => change(input, (stranger, count) => links.viewChange(context, stranger, input.body, count)),
    viewCreate: (input) => change(input, (stranger, count) => links.viewCreate(context, stranger, input.body, count)),
    viewDelete: (input) => change(input, (stranger, count) => links.viewDelete(context, stranger, input.body, count)),
    viewChoices: (input) => look(input, (stranger) => links.viewChoices(context, stranger, input.body, counting(input.address, ['formSearchesPerAddress']))),
    async viewFile({ address, params, query: { page, item, ...proof } }) {
      const { viewLinkId, recordId, fieldId, attachmentId } = params;
      if (!isId('viewLink', viewLinkId) || !isId('record', recordId) || !isId('field', fieldId) || !isId('attachment', attachmentId)) throw links.closedLink();
      const place: FilePlace = { pageId: page, item, recordId, fieldId, attachmentId };
      const link = links.linkById(db, viewLinkId);
      if (!link || !fileFits(accounts, link, partsOf(place), proof)) throw links.closedLink();
      return new FileAnswer(await inLane(link, () => links.viewFile(context, strangerWith(link, address), place)));
    },
  };
}
/** What the address of a file is good for. */
const partsOf = ({ pageId, item, recordId, fieldId, attachmentId }: FilePlace): string[] => [pageId, String(item ?? ''), recordId, fieldId, attachmentId];
