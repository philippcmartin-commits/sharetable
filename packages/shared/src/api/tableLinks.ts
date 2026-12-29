import { z } from 'zod';
import type { Id } from '../model/ids.ts';
import { idSchema } from '../model/ids.ts';
import { nameSchema } from '../model/names.ts';
import { phrase } from '../language/speech.ts';
import { VIEW_LINK } from './viewLinkLimits.ts';
import type { NewViewLink, Reach, SharedTable } from './viewLinks.ts';

/** `viewId`: only its records, in its order. null: all of them. `fieldIds`: in this order. A field or a table that is added later isn't shared by that. */
const table = z.strictObject({ tableId: idSchema('table'), viewId: idSchema('view').nullable().default(null), fieldIds: z.array(idSchema('field')).min(1).max(500) });
const isOnce = (ids: readonly string[]): boolean => new Set(ids).size === ids.length;
const tables = z.array(table).min(1).max(VIEW_LINK.tables)
  .refine((all) => isOnce(all.map(({ tableId }) => tableId)), phrase('A table can be chosen once')).refine((all) => all.every(({ fieldIds }) => isOnce(fieldIds)), phrase('A field can be chosen once'));
/** What people without an account may do there. Creating and deleting need changing as well. */
const rights = { mayChange: z.boolean().default(false), mayCreate: z.boolean().default(false), mayDelete: z.boolean().default(false) };
const what = { name: nameSchema(255), tables, ...rights };
const fits = (all: { mayChange: boolean; mayCreate: boolean; mayDelete: boolean }): boolean => all.mayChange || (!all.mayCreate && !all.mayDelete);
const needsChange = { path: ['mayChange'], message: phrase('Who may create or delete may also change') };

export const previewTableLinkSchema = z.strictObject(what).refine(fits, needsChange);
/** `version`: from the preview. If a table, a field or the view is another one by now, the answer is `conflict`. The rest is as for `createViewLink`. */
export const createTableLinkSchema = z.strictObject({
  ...what, version: z.string().min(1).max(100), password: z.string().min(VIEW_LINK.shortestPassword).max(200).nullable().default(null), expiresAt: z.iso.datetime().nullable(), despiteRules: z.boolean().default(false),
}).refine(fits, needsChange);

export interface TableLinkPreview { tables: SharedTable[]; version: string }
export interface NewTableLink extends NewViewLink { interfaceId: Id<'interface'> }
/** An interface with links that shows some of the tables already. */
export interface LinkedInterface { id: Id<'interface'>; name: string; tableIds: Id<'table'>[]; /** One of its links works now. */ isOpen: boolean }
export interface TableLinksAnswer {
  interfaces: LinkedInterface[]; /** Fields that a rule hides from somebody. The window doesn't suggest them. */ ruledFields: Id<'field'>[];
  /** The switches for the whole installation. */ isAllowed: boolean; mayAllowChanges: boolean; /** null: nobody can come from another computer now. */ reach: Reach | null;
}
