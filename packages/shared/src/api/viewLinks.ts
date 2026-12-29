import { z } from 'zod';
import type { Id } from '../model/ids.ts';
import { idSchema } from '../model/ids.ts';
import type { ShownLook } from '../model/lookPictures.ts';
import type { InterfaceNavigation } from '../model/looks.ts';
import { nameSchema } from '../model/names.ts';
import { phrase } from '../language/speech.ts';
import type { NamedUser } from './comments.ts';
import type { ExtensionCode } from './extensions.ts';
import type { FormChoices } from './forms.ts';
import type { ListAnswer } from './lists.ts';
import { listRecordsSchema } from './lists.ts';
import type { ItemAnswer, PageSummary, PageView } from './pages.ts';
import { readItemSchema } from './pages.ts';
import type { ApiRecord, ReadAt } from './records.ts';
import { VIEW_LINK } from './viewLinkLimits.ts';

/** Pages of an interface that everybody with the link may look at. `extension`: a page that runs an extension stays closed without it, because its code goes along. */
const page = z.strictObject({ pageId: idSchema('page'), extension: z.boolean().default(false) });
const isOnce = (all: readonly { pageId: string }[]): boolean => new Set(all.map(({ pageId }) => pageId)).size === all.length;
const pages = z.array(page).min(1).max(VIEW_LINK.pages).refine(isOnce, phrase('A page can be chosen once'));
/** `version`: from the preview. If the page, or a field behind it, is another one by now, the answer is `conflict`: nobody says yes to what they haven't seen. */
const seenPages = z.array(page.extend({ version: z.string().min(1).max(100) })).min(1).max(VIEW_LINK.pages).refine(isOnce, phrase('A page can be chosen once'));
const password = z.string().min(VIEW_LINK.shortestPassword).max(200);
/** null: never. */
const until = z.iso.datetime().nullable();
/** Has to be said if there are rules for certain people, groups or roles: a stranger is none of them, so nothing of that counts through the link. */
const despiteRules = z.boolean().default(false);

/** With `mayChange` strangers do what the pages let a reader do, and move records to the trash only with `mayDelete` as well. */
const rights = { mayChange: z.boolean().default(false), mayDelete: z.boolean().default(false) };
const fits = ({ mayChange, mayDelete }: { mayChange: boolean; mayDelete: boolean }): boolean => mayChange || !mayDelete;
const needsChange = { path: ['mayDelete'], message: phrase('Who may delete may also change') };

export const previewViewLinkSchema = z.strictObject({ pages, ...rights }).refine(fits, needsChange);
/** `expiresAt` has no default, so that nobody makes an endless link without saying so. */
export const createViewLinkSchema = z.strictObject({ name: nameSchema(255), pages: seenPages, password: password.nullable().default(null), expiresAt: until, despiteRules, ...rights }).refine(fits, needsChange);
/** `pages`: the only thing that says yes to pages as they are now. Whatever else changes, one that is left out stays so. `password` null: takes it away. `mayChange` and `mayDelete` can only be switched on together with `pages`. */
export const updateViewLinkSchema = z.strictObject({
  name: nameSchema(255).optional(), pages: seenPages.optional(), password: password.nullable().optional(), expiresAt: until.optional(), isOn: z.boolean().optional(), despiteRules,
  mayChange: z.boolean().optional(), mayDelete: z.boolean().optional(),
});

/** The secret from the address after "#", and what came for the right password. Both are in the body, so they never stand in a log. */
const byLink = { secret: z.string().min(20).max(100), pass: z.string().max(200).optional() };
const onPage = { ...byLink, pageId: idSchema('page') };
/** The table of a page, or of one place on a dashboard or in an extension, as in `doorSchema`. */
const inTable = { ...onPage, item: z.int().min(0).max(39).optional(), tableId: idSchema('table') };
/** `again`: a page that is open already asks what there is now. That isn't counted as opening it. */
export const openViewSchema = z.strictObject({ ...byLink, password: z.string().max(200).optional(), again: z.boolean().default(false) });
export const viewPageSchema = z.strictObject(onPage);
/** `asked`: as for `listRecords`. A view belongs to the base, so none can be named. */
export const viewRecordsSchema = z.strictObject({ ...inTable, asked: listRecordsSchema.omit({ viewId: true }) });
export const viewRecordSchema = z.strictObject({ ...inTable, recordId: idSchema('record') });
export const viewItemSchema = z.strictObject({ ...onPage, item: z.int().min(0).max(39), asked: readItemSchema });
/** One record per request. `version`: the one that came with the record. If somebody changed one of these fields since then, the answer is `conflict`. */
const values = z.record(idSchema('field'), z.unknown()).refine((all) => Object.keys(all).length <= 500, phrase('At most 500 fields'));
/** As in `updateRecords`, but it makes nothing new: no option and no record. */ const convertText = z.boolean().default(false);
export const viewChangeSchema = z.strictObject({ ...inTable, recordId: idSchema('record'), version: z.string().min(1).max(200), convertText, fields: values.refine((all) => Object.keys(all).length > 0, phrase('No field to change')) });
export const viewCreateSchema = z.strictObject({ ...inTable, fields: values, convertText });
/** Into the trash. Bringing it back is up to people of the base. */
export const viewDeleteSchema = z.strictObject({ ...inTable, recordId: idSchema('record') });
/** Records that a link field of the page takes. */
export const viewChoicesSchema = z.strictObject({ ...onPage, item: inTable.item, fieldId: idSchema('field'), search: z.string().trim().min(2).max(100) });
/** A picture can't send the secret, so the server signs the address of one file for a few minutes. */
export const viewFileSchema = z.strictObject({ page: idSchema('page'), item: z.coerce.number().int().min(0).max(39).optional(), until: z.string().regex(/^\d{1,15}$/), proof: z.string().regex(/^[\w-]{43}$/) });

/** `pass`: goes along with every other request if the link has a password. */
export interface OpenedView { pass: string | null; name: string; look?: ShownLook; navigation?: InterfaceNavigation; pages: PageSummary[] }
/** Without the IDs of the base and the interface, which lead nowhere for a stranger. */
export type SharedPage = Omit<PageView, 'baseId' | 'interfaceId'>;
/** What of the usual answers a stranger gets. The address of a file is a signed one. */
export type SharedRecords = Omit<ListAnswer, 'comments' | 'records'> & { records: (SharedRow | null)[] };
/** `version`: only where it can be changed. Another text at each reading, so it doesn't tell that somebody changed a field that isn't shown. */
export interface SharedRow extends ApiRecord { version?: string }
export type SharedRecord = SharedRow & ReadAt;
/** `record` null: it is saved, and the page doesn't show it any more. */
export interface SharedChange extends ReadAt { record: SharedRow | null }
export type SharedChoices = FormChoices;
export type SharedItem = ItemAnswer;
export type SharedCode = ExtensionCode;

interface ViewLinkPage {
  pageId: Id<'page'>; /** null: the page is gone. */ name: string | null; /** Its extension may run for strangers. */ extension: boolean;
  /** It stays closed whatever is changed about the link, until somebody says yes to it by naming it. */ isLeftOut: boolean;
  /** Why nobody sees this page now, although the link has it. */ problem: string | null;
}
export interface ViewLinkSummary {
  /** Strangers may change what the pages let readers change, and move records to the trash. */ mayChange: boolean; mayDelete: boolean;
  id: Id<'viewLink'>; name: string; pages: ViewLinkPage[]; hasPassword: boolean; isOn: boolean; expiresAt: string | null; createdAt: string;
  /** Whose rights keep it open: whoever made it, or opened it anew. null: the account is gone. */ keptBy: NamedUser | null;
  /** How often somebody opened it. Not who. */ opened: number;
  /** Why nobody gets anything, although it is on. */ problem: string | null;
  /** The pages show something of tables with rules for certain people, groups or roles, which don't count here. */ hasOtherRules: boolean;
}
/** How others get to this server. `needsCertificate`: only computers that have joined it accept its certificate. */
export interface Reach { origin: string; needsCertificate: boolean }
export interface ViewLinksAnswer {
  links: ViewLinkSummary[]; /** The published pages that a link can have. */ pages: PageSummary[];
  /** The switches for the whole installation. */ isAllowed: boolean; mayAllowChanges: boolean; /** null: nobody can come from another computer now. */ reach: Reach | null;
}
/** `secret` is shown this once. */
export interface NewViewLink { id: Id<'viewLink'>; secret: string }

/** `drawsOn`: what flows into the field and isn't on the page itself. */
export interface SharedField { name: string; drawsOn: string[] }
export interface SharedTable {
  /** What everybody with the link can write into, and whether they can make and delete records. */ changes: { fields: string[]; create: boolean; delete: boolean };
  name: string; /** Names of the pages that show it. */ pages: string[]; fields: SharedField[];
  /** Tables whose records are named, or give values, through its links. */ names: string[];
  /** Tables from whose records something here is worked out, such as a sum. All of them count there. */ workedOutFrom: string[];
  /** Fields that the pages only sort or filter by. */ used: string[]; /** Rules for certain people, groups or roles, which don't count here. */ hasOtherRules: boolean;
}
/** `secret` opens the same page as the link will, for `VIEW_LINK.trialMinutes`. `tables`: what everybody with the link can read. `extensions`: pages whose code can be read. */
export interface ViewLinkPreview { secret: string; tables: SharedTable[]; extensions: { page: string; name: string }[]; /** Goes back with the yes. */ versions: { pageId: Id<'page'>; version: string }[] }
