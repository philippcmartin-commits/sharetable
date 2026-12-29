import { z } from 'zod';
import type { ScopedPermission } from '../access/permissions.ts';
import { LIST_LIMITS } from './recordLimits.ts';
import { filterGroupSchema } from '../model/filters.ts';
import { idSchema } from '../model/ids.ts';
import type { Id } from '../model/ids.ts';
import { interfacePictureSchema } from '../model/interfacePictures.ts';
import type { InterfacePicture } from '../model/interfacePictures.ts';
import { interfaceLookSchema, interfaceNavigationSchema } from '../model/looks.ts';
import type { InterfaceLook, InterfaceNavigation } from '../model/looks.ts';
import { nameSchema } from '../model/names.ts';
import { pageConfigSchema } from '../model/pages.ts';
import type { PageConfig } from '../model/pages.ts';
import { revisionSchema } from '../model/revision.ts';
import type { NamedUser } from './comments.ts';
import type { UsedExtension } from './extensions.ts';
import type { FormChoices } from './forms.ts';
import type { ReadAt } from './records.ts';
import type { TableDescription } from './structure.ts';
import { phrase } from '../language/speech.ts';

/**
 * The door (decision 017). A route with `doors: true` takes these in its query, and then the rights are those of the page and not of the base.
 * Without `page` it is the door of the base, which is closed for whoever only has the interface.
 */
export const doorSchema = z.strictObject({
  page: idSchema('page').optional(), /** Number, chart or list on a dashboard, or a table of an extension. */ item: z.coerce.number().int().min(0).max(39).optional(),
  /** "1": as it is being built. Needs `interface.edit`. */ draft: z.literal('1').optional(),
}).refine(({ page, item, draft }) => page !== undefined || (item === undefined && draft === undefined), phrase('Only together with a page'));

export const createInterfaceSchema = z.strictObject({ name: nameSchema(255), description: z.string().max(5000).default(''), picture: interfacePictureSchema.default(null) });
export const updateInterfaceSchema = z.strictObject({ name: nameSchema(255).optional(), description: z.string().max(5000).optional(), picture: interfacePictureSchema.optional(),
  /** null: as the app looks. */ look: interfaceLookSchema.nullable().optional(), navigation: interfaceNavigationSchema.nullable().optional(),
  /** null: to the end. */ before: idSchema('interface').nullable().optional() });
export const createPageSchema = z.strictObject({ name: nameSchema(255), draft: pageConfigSchema });
/** `ifRevision`: with another one the answer is `conflict` and nothing changes. The editor always sends it with a draft. */
export const updatePageSchema = z.strictObject({ name: nameSchema(255).optional(), draft: pageConfigSchema.optional(), before: idSchema('page').nullable().optional(), ifRevision: revisionSchema.optional() });
/** What a reader of a dashboard has chosen. Only fields that are shown. */
export const readItemSchema = z.strictObject({ filter: filterGroupSchema.nullable().default(null) });
/** For a link field that can be changed on this page. `item` as in the door. */
export const pageChoicesSchema = z.strictObject({ item: z.number().int().min(0).max(39).optional(), fieldId: idSchema('field'), search: z.string().max(200).default('') });
/** `mayAdd`: this person can also make one that isn't there yet, see `linkNewRecords`. */
export interface PageChoices extends FormChoices { mayAdd: boolean }

export type PageType = PageConfig['type'];
export interface PageSummary {
  id: Id<'page'>; name: string; /** Of what readers see, or of the draft for builders. */ type: PageType;
  /** Only for builders. */ building?: { isPublished: boolean; hasChanges: boolean };
}
/** For whoever has any role on it. Someone who only has the interface finds it here and in the list of workspaces, and nothing about the base. */
export interface InterfaceSummary {
  id: Id<'interface'>; name: string; description: string; picture: InterfacePicture;
  /** Missing: as the app looks. */ look?: InterfaceLook; /** Missing: at the side in the app, on top by link. */ navigation?: InterfaceNavigation;
  /** Whether they may give roles on it. */ canShare: boolean; baseId: Id<'base'>; permissions: ScopedPermission[];
  /** In their order. Readers get only published ones. */ pages: PageSummary[];
}
/** What is behind a page as this person may see it: the table through this door, with only the fields of the page. Its views are always empty.
 * For a number or a chart also the fields it measures and groups by that are not shown (they are not in `source.fields` then): only name, type and what is needed to write a value. */
export interface PagePart {
  /** Place on a dashboard, else null. */ item: number | null; table: TableDescription;
  /** Fields without a value that the page sorts, groups or measures by; for builders only, else empty. */ unseen: Id<'field'>[];
}
export interface PageView {
  id: Id<'page'>; interfaceId: Id<'interface'>; baseId: Id<'base'>; name: string; timeZone: string;
  /** Conditions, sorts and colours on fields that the reader can't see are left out, and so are buttons that would do nothing. In a draft for builders everything is there. */
  config: PageConfig; parts: PagePart[];
  /** Something is missing that the page needs, for example a deleted field. For readers one sentence, for builders what and where. */ problems: PageProblem[];
  /** Only for a page with an extension. null: none is chosen, or it is gone. */ extension?: UsedExtension | null;
}
export interface PageDraft extends PageView {
  revision: string; isPublished: boolean; hasChanges: boolean; publishedAt: string | null; publishedBy: NamedUser | null;
  /** Which right this person lacks to publish the draft as it is, in the words of the refusal, so that it is known before trying. null: none. */ publishRefusal: string | null;
  /** What publishing the draft means for people who look at the page by link. */ linkWarnings: string[];
  /** What was published, to say what is different. Cut like `config`, so not what a reader gets. null: readers have nothing. */ published: PageConfig | null;
  /** It works and can be published, but the extension asks for more than it gets here. */ hints: PageProblem[];
}
export interface PageProblem { path: (string | number)[]; message: string }

/** At most `DASHBOARD_MOST.groups` groups; the smallest, or of dates the earliest, are put together as the last one, with `key` null and `isRest`. */
export const DASHBOARD_MOST = { groups: 200, series: 20, list: LIST_LIMITS.window } as const;
export interface ChartGroup { /** ID of the option or record, the beginning of the day, week and so on, or the value. null: empty. */ key: string | number | boolean | null; name: string; color: string | null; isRest?: true }
/** null: there was nothing to measure. `values`: for each series one line with a number for each group; without `splitBy` there are no series and one line. */
export type ItemAnswer = ReadAt & ({ kind: 'number'; value: number | string | null; count: number } | { kind: 'chart'; groups: ChartGroup[]; series: ChartGroup[]; values: (number | null)[][]; count: number });
